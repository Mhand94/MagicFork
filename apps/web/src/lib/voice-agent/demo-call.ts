import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, isNull, like, sql } from "drizzle-orm";

import { db } from "@/db";
import { calls, type CallOutcomeValue, type TranscriptLine } from "@/db/schema";
import { DEMO_CALL_PREFIX, DEMO_CALLER_PHONE, isDemoCall } from "@/lib/demo";
import { spokenTime, utcToZoned } from "@/lib/reservation-rules";
import {
  type AgentRestaurant,
  createReservation,
  findAvailability,
  getCall,
  markTransferred,
  startCall,
} from "@/lib/reservations";

import { greetingFor } from "./prompt";

/**
 * Appel de démonstration : une conversation écrite d'avance qui se déroule réplique par réplique,
 * comme un vrai appel. Elle sert à montrer le produit sans compte Twilio ni clé d'API : le volet de
 * notifications s'ouvre, la transcription s'écrit, puis une vraie réservation est enregistrée (table
 * choisie avec les mêmes règles que l'agent). L'appel est marqué comme démonstration partout.
 */

const PARTY_SIZE = 4;
const GUEST = "Camille Laurent";
/** Créneaux essayés pour le lendemain, dans l'ordre. */
const WISHES = ["20:00", "20:30", "19:30", "21:00", "19:00", "13:00", "12:30"];

/** Demain, à la date du restaurant (AAAA-MM-JJ). */
function tomorrow(now: Date) {
  const day = new Date(`${utcToZoned(now).date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

async function firstFreeSlot(restaurant: AgentRestaurant, date: string, now: Date) {
  for (const time of WISHES) {
    const availability = await findAvailability(restaurant, { date, time, partySize: PARTY_SIZE }, now);
    if (availability.available) return time;
  }
  return null;
}

/** Délai minimal entre deux répliques : plusieurs écrans ouverts ne font pas défiler l'appel plus vite. */
const MIN_GAP_MS = 3_000;

/**
 * Ajoute la réplique numéro `position` (nombre de répliques déjà écrites). Renvoie false si un autre
 * écran l'a déjà écrite : la condition sur la longueur rend l'ajout unique.
 */
async function say(
  restaurantId: string,
  callId: string,
  position: number,
  role: TranscriptLine["role"],
  text: string,
  end?: CallOutcomeValue,
) {
  const line: TranscriptLine = { role, text, at: new Date().toISOString() };
  const written = await db
    .update(calls)
    .set({
      transcript: sql`${calls.transcript} || ${JSON.stringify([line])}::jsonb`,
      ...(end ? { outcome: end, endedAt: sql`coalesce(${calls.endedAt}, now())` } : {}),
    })
    .where(
      and(
        eq(calls.id, callId),
        eq(calls.restaurantId, restaurantId),
        isNull(calls.endedAt),
        sql`jsonb_array_length(${calls.transcript}) = ${position}`,
      ),
    )
    .returning({ id: calls.id });
  return written.length > 0;
}

/** Démarre l'appel de démonstration (ou reprend celui qui est déjà en cours) : l'agent décroche. */
export async function startDemoCall(restaurant: AgentRestaurant): Promise<string> {
  const [running] = await db
    .select({ id: calls.id })
    .from(calls)
    .where(
      and(
        eq(calls.restaurantId, restaurant.id),
        like(calls.id, `${DEMO_CALL_PREFIX}%`),
        isNull(calls.endedAt),
      ),
    )
    .limit(1);
  if (running) return running.id;

  const call = await startCall({
    id: `${DEMO_CALL_PREFIX}${randomUUID()}`,
    restaurantId: restaurant.id,
    channel: "phone",
    callerPhone: DEMO_CALLER_PHONE,
    greeting: greetingFor(restaurant),
  });
  return call.id;
}

/**
 * Fait avancer l'appel d'une réplique. L'étape se déduit du nombre de répliques déjà écrites : la
 * fonction peut être rappelée par n'importe quel onglet sans perdre le fil. `done` : l'appel est fini.
 */
export async function advanceDemoCall(
  restaurant: AgentRestaurant,
  callId: string,
): Promise<{ done: boolean }> {
  if (!isDemoCall(callId)) return { done: true };
  const call = await getCall(restaurant.id, callId);
  if (!call || call.endedAt) return { done: true };

  // Quelqu'un a cliqué sur « Reprendre l'appel » : l'agent passe la main, comme au téléphone.
  if (call.takeoverRequestedAt) {
    await markTransferred(restaurant.id, callId, "Je vous passe un membre de l'équipe, ne quittez pas.");
    return { done: true };
  }

  const position = call.transcript.length;
  const last = call.transcript.at(-1);
  if (last && Date.now() - new Date(last.at).getTime() < MIN_GAP_MS) return { done: false };
  const speak = (role: TranscriptLine["role"], text: string, end?: CallOutcomeValue) =>
    say(restaurant.id, callId, position, role, text, end);
  const now = new Date();
  const date = tomorrow(now);

  switch (position) {
    case 1:
      await speak(
        "caller",
        "Bonjour, je voudrais réserver une table pour quatre personnes demain soir, vers vingt heures.",
      );
      return { done: false };
    case 2: {
      const time = await firstFreeSlot(restaurant, date, now);
      if (!time) {
        await speak(
          "agent",
          "Je suis désolé, nous sommes complets demain. Je préviens l'équipe pour qu'elle vous rappelle dès qu'une table se libère.",
          "information",
        );
        return { done: true };
      }
      await speak(
        "agent",
        `Bien sûr. Demain à ${spokenTime(time)}, pour quatre personnes, c'est possible. À quel nom dois-je réserver ?`,
      );
      return { done: false };
    }
    case 3:
      await speak("caller", `Au nom de ${GUEST}. C'est pour un anniversaire.`);
      return { done: false };
    case 4: {
      const time = await firstFreeSlot(restaurant, date, now);
      if (!time) {
        await speak(
          "agent",
          "Je suis désolé, la dernière table vient d'être prise. Je préviens l'équipe pour qu'elle vous rappelle.",
          "information",
        );
        return { done: true };
      }
      // La réplique d'abord : elle réserve l'étape, un second écran ne créera pas de doublon.
      const mine = await speak(
        "agent",
        `C'est noté : une table pour quatre au nom de Laurent, demain à ${spokenTime(time)}. J'ai précisé que c'est pour un anniversaire. Puis-je faire autre chose pour vous ?`,
      );
      if (mine) {
        await createReservation(
          restaurant,
          {
            date,
            time,
            partySize: PARTY_SIZE,
            guestName: GUEST,
            phone: DEMO_CALLER_PHONE,
            notes: "Anniversaire",
          },
          { source: "phone_agent", callId },
          now,
        );
      }
      return { done: false };
    }
    case 5:
      await speak("caller", "Non, c'est parfait. Merci beaucoup !");
      return { done: false };
    default:
      await speak("agent", "Merci à vous, à demain. Bonne journée !", "reservation_created");
      return { done: true };
  }
}
