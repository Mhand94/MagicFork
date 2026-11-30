import "server-only";

import { and, eq, gt, gte, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { calls, diningTables, reservations, reviews } from "@/db/schema";
import { callHref, clientHref } from "@/lib/client-key";
import { isDemoCall } from "@/lib/demo";
import type { Notice } from "@/lib/notice-types";
import { spokenDate, spokenTime, utcToZoned } from "@/lib/reservation-rules";

/**
 * Ce qui mérite de prévenir l'équipe, quel que soit l'onglet ouvert : un appel que l'agent vocal est
 * en train de traiter, une réservation qu'il vient de prendre, un nouvel avis.
 * L'appelant DOIT avoir vérifié que l'utilisateur est membre du restaurant.
 */

/** Un appel jamais clos (raccroché sans que Twilio le signale) n'est plus « en cours » au bout d'un moment. */
const LIVE_FOR_MS = 30 * 60_000;

const ENDED_TITLES: Record<(typeof calls.$inferSelect)["outcome"], string> = {
  in_progress: "Appel terminé",
  reservation_created: "Appel terminé : réservation prise",
  reservation_cancelled: "Appel terminé : réservation annulée",
  transferred: "Appel repris par l'équipe",
  information: "Appel terminé : simple renseignement",
  missed: "Appel manqué",
};

const shorten = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/**
 * Les notifications à afficher. Les appels en cours sont toujours renvoyés (leur texte suit la
 * conversation) ; le reste ne l'est que s'il est apparu après `since` — null au premier appel :
 * on n'annonce pas le passé à quelqu'un qui vient d'ouvrir la page.
 */
export async function getNotices(
  restaurantId: string,
  since: Date | null,
): Promise<{ cursor: string; notices: Notice[] }> {
  const now = new Date();
  const phoneCalls = and(eq(calls.restaurantId, restaurantId), eq(calls.channel, "phone"));

  const [live, ended, booked, reviewed] = await Promise.all([
    db
      .select()
      .from(calls)
      .where(
        and(phoneCalls, isNull(calls.endedAt), gte(calls.startedAt, new Date(now.getTime() - LIVE_FOR_MS))),
      ),
    since
      ? db
          .select()
          .from(calls)
          .where(and(phoneCalls, gt(calls.endedAt, since)))
      : [],
    since
      ? db
          .select({
            id: reservations.id,
            guestName: reservations.guestName,
            phone: reservations.phone,
            partySize: reservations.partySize,
            startsAt: reservations.startsAt,
            createdAt: reservations.createdAt,
            tableLabel: sql<string | null>`coalesce(${diningTables.name}, ${diningTables.label})`,
          })
          .from(reservations)
          .leftJoin(diningTables, eq(diningTables.id, reservations.tableId))
          .where(
            and(
              eq(reservations.restaurantId, restaurantId),
              eq(reservations.source, "phone_agent"),
              gt(reservations.createdAt, since),
            ),
          )
      : [],
    since
      ? db
          .select()
          .from(reviews)
          .where(and(eq(reviews.restaurantId, restaurantId), gt(reviews.createdAt, since)))
      : [],
  ]);

  const notices: Notice[] = [];

  for (const call of live) {
    const last = call.transcript.at(-1);
    const caller = isDemoCall(call.id) ? "Appel de démonstration" : (call.callerPhone ?? "Numéro masqué");
    notices.push({
      id: `call:${call.id}`,
      kind: "call",
      live: true,
      title: "L'agent vocal est en ligne",
      body: last
        ? `${caller} · ${last.role === "caller" ? "Client" : "Agent"} : ${shorten(last.text, 140)}`
        : `${caller} · l'appel commence.`,
      href: callHref(call.id),
      at: call.startedAt.toISOString(),
    });
  }
  for (const call of ended) {
    notices.push({
      id: `call:${call.id}`,
      kind: "call",
      live: false,
      title: ENDED_TITLES[call.outcome],
      body: isDemoCall(call.id) ? "Appel de démonstration" : (call.callerPhone ?? "Numéro masqué"),
      href: callHref(call.id),
      at: (call.endedAt ?? now).toISOString(),
    });
  }
  for (const reservation of booked) {
    const local = utcToZoned(reservation.startsAt);
    notices.push({
      id: `reservation:${reservation.id}`,
      kind: "reservation",
      live: false,
      title: "Réservation prise par l'agent vocal",
      body: [
        reservation.guestName,
        `${reservation.partySize} pers.`,
        `${spokenDate(local.date)} à ${spokenTime(local.time)}`,
        reservation.tableLabel ? `table ${reservation.tableLabel}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      href: clientHref(reservation.phone, reservation.guestName),
      at: reservation.createdAt.toISOString(),
    });
  }
  for (const review of reviewed) {
    notices.push({
      id: `review:${review.id}`,
      kind: "review",
      live: false,
      title: review.rating ? `Nouvel avis Google · ${review.rating} sur 5` : "Nouvel avis Google",
      body: review.body
        ? `${review.author ?? "Un client"} : « ${shorten(review.body, 160)} »`
        : review.rating
          ? `${review.author ?? "Un client"} a laissé une note, sans commentaire.`
          : "Un client vient de laisser un avis. Son texte apparaîtra dès que Google le transmet.",
      href: "/dashboard/rapports",
      at: review.createdAt.toISOString(),
    });
  }

  return { cursor: now.toISOString(), notices };
}
