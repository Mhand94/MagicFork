"use server";

import { z } from "zod";

import { isDemoCall } from "@/lib/demo";
import { toE164 } from "@/lib/phone";

import { callsFeed } from "./feed";

import {
  type Call,
  getAgentRestaurant,
  markTransferred,
  requestTakeover,
  saveAgentNumbers,
} from "@/lib/reservations";
import { getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";
import { answerCaller, getCall, openCall } from "@/lib/voice-agent/call";
import { advanceDemoCall, startDemoCall } from "@/lib/voice-agent/demo-call";
import { redirectLiveCall, takeOver } from "@/lib/voice-agent/twilio";

/**
 * Actions de la page « Agent vocal » : journal des appels, reprise d'un appel par l'équipe, numéros,
 * et simulateur. Chaque action revérifie la session et l'appartenance au restaurant ; le restaurant
 * ne vient jamais de la requête.
 */

async function currentRestaurant() {
  const user = await requireUser();
  const membership = await getUserRestaurant(user.id);
  return membership ? getAgentRestaurant(membership.id) : null;
}

/* ------------------------------------------------------------------ journal et reprise */

/** Derniers appels avec leur transcription : la page les relit toutes les quelques secondes. */
/** Ce qui relie un appel à la réservation prise pendant cet appel. */
export type CallLink = { guestName: string; clientHref: string; summary: string };

export type CallsFeed = { calls: Call[]; links: Record<string, CallLink> };

/** Le journal des appels, avec pour chacun la réservation qui en est sortie. */
export async function listCallsAction(): Promise<CallsFeed> {
  const restaurant = await currentRestaurant();
  return restaurant ? callsFeed(restaurant.id) : { calls: [], links: {} };
}

export type TakeoverResult = { ok: true; immediate: boolean } | { ok: false; error: string };

/**
 * Un membre de l'équipe reprend un appel en cours : l'appel sonne sur le numéro de l'équipe.
 * Si Twilio peut être joint, le transfert est immédiat ; sinon l'agent passe la main dès que la
 * personne a fini sa phrase.
 */
export async function takeOverCallAction(raw: unknown): Promise<TakeoverResult> {
  const restaurant = await currentRestaurant();
  if (!restaurant) return { ok: false, error: "Aucun restaurant rattaché à votre compte." };
  const callId = z.string().min(1).max(64).safeParse(raw);
  if (!callId.success) return { ok: false, error: "Appel invalide." };

  // Appel de démonstration : pas de téléphone à faire sonner, l'agent passe la main à la réplique suivante.
  if (isDemoCall(callId.data)) {
    const demo = await requestTakeover(restaurant.id, callId.data);
    return demo ? { ok: true, immediate: false } : { ok: false, error: "Cet appel vient de se terminer." };
  }

  const staffPhone = restaurant.settings.staffPhone;
  if (!staffPhone) {
    return { ok: false, error: "Renseignez d'abord le numéro de l'équipe : c'est lui qui sonnera." };
  }
  const existing = await getCall(restaurant.id, callId.data);
  if (!existing || existing.channel !== "phone") return { ok: false, error: "Cet appel est introuvable." };
  if (existing.endedAt) return { ok: false, error: "Cet appel est déjà terminé." };

  const call = await requestTakeover(restaurant.id, callId.data);
  if (!call) return { ok: false, error: "Cet appel vient de se terminer." };

  const immediate = await redirectLiveCall(call.id, staffPhone);
  if (immediate) await markTransferred(restaurant.id, call.id, takeOver(staffPhone).said);
  return { ok: true, immediate };
}

/* ------------------------------------------------------------------ numéros */

const numbers = z.object({ phoneNumber: z.string().max(30), staffPhone: z.string().max(30) });

export async function saveAgentNumbersAction(
  raw: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const restaurant = await currentRestaurant();
  if (!restaurant) return { ok: false, error: "Aucun restaurant rattaché à votre compte." };
  const parsed = numbers.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Numéros invalides." };

  const phoneNumber = toE164(parsed.data.phoneNumber);
  const staffPhone = toE164(parsed.data.staffPhone);
  if (phoneNumber === undefined || staffPhone === undefined) {
    return { ok: false, error: "Numéro non reconnu. Exemple : 06 12 34 56 78 ou +33 6 12 34 56 78." };
  }
  if (phoneNumber && phoneNumber === staffPhone) {
    return {
      ok: false,
      error: "Le numéro de l'équipe doit être différent de celui de l'agent, sinon l'appel tourne en rond.",
    };
  }
  try {
    await saveAgentNumbers(restaurant.id, { phoneNumber, staffPhone });
  } catch {
    return { ok: false, error: "Ce numéro est déjà utilisé par un autre restaurant." };
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ simulateur */

/**
 * Simulateur d'appel : la même conversation qu'au téléphone, par écrit, pour essayer l'agent avant de
 * brancher le numéro. Les réservations prises ici sont réelles (elles bloquent une table).
 */
export type SimulatorReply =
  | { ok: true; callId: string; reply: string; ended: boolean; events: string[] }
  | { ok: false; error: string };

/** L'agent décroche : renvoie sa phrase d'accueil. */
export async function startSimulatedCallAction(): Promise<SimulatorReply> {
  const restaurant = await currentRestaurant();
  if (!restaurant) return { ok: false, error: "Aucun restaurant rattaché à votre compte." };
  const call = await openCall({ restaurant, channel: "simulator", callerPhone: null });
  return { ok: true, callId: call.id, reply: call.transcript[0]?.text ?? "", ended: false, events: [] };
}

const message = z.object({
  callId: z.string().startsWith("sim_").max(64),
  text: z.string().trim().min(1).max(500),
});

/** L'appelant dit quelque chose : renvoie la réponse de l'agent. */
export async function sendSimulatedMessageAction(raw: unknown): Promise<SimulatorReply> {
  const restaurant = await currentRestaurant();
  if (!restaurant) return { ok: false, error: "Aucun restaurant rattaché à votre compte." };
  const parsed = message.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Message invalide." };

  // L'appel doit appartenir au restaurant de la personne connectée.
  const call = await getCall(restaurant.id, parsed.data.callId);
  if (!call || call.channel !== "simulator") return { ok: false, error: "Cet appel de test n'existe plus." };

  const turn = await answerCaller({ restaurant, call, callerSaid: parsed.data.text });
  return {
    ok: true,
    callId: call.id,
    reply: turn.reply,
    ended: turn.ended || Boolean(turn.failed),
    events: turn.events,
  };
}

/* ------------------------------------------------------------------ appel de démonstration */

/**
 * Lance un appel de démonstration : une conversation écrite d'avance, jouée comme un vrai appel, qui
 * se termine par une vraie réservation. Sert à montrer le produit sans téléphonie.
 */
export async function startDemoCallAction(): Promise<
  { ok: true; callId: string } | { ok: false; error: string }
> {
  const restaurant = await currentRestaurant();
  if (!restaurant) return { ok: false, error: "Aucun restaurant rattaché à votre compte." };
  return { ok: true, callId: await startDemoCall(restaurant) };
}

/** Fait avancer l'appel de démonstration d'une réplique (appelé toutes les quelques secondes). */
export async function advanceDemoCallAction(raw: unknown): Promise<{ done: boolean }> {
  const restaurant = await currentRestaurant();
  const callId = z.string().min(1).max(64).safeParse(raw);
  if (!restaurant || !callId.success) return { done: true };
  return advanceDemoCall(restaurant, callId.data);
}
