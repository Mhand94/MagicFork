"use server";

import { z } from "zod";

import { toE164 } from "@/lib/phone";
import { checkRequest, describeHours, nearbyTimes } from "@/lib/reservation-rules";
import { createReservation, getAgentRestaurant, setReservationStatus } from "@/lib/reservations";
import { getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";

const input = z.object({
  reservationId: z.uuid(),
  status: z.enum(["confirmed", "seated", "completed", "cancelled", "no_show"]),
});

/**
 * Change le statut d'une réservation (arrivée, annulation, absence).
 * La session et l'appartenance au restaurant sont revérifiées ; le restaurant ne vient jamais de la requête.
 */
export async function setReservationStatusAction(raw: unknown): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);
  const parsed = input.safeParse(raw);
  if (!restaurant || !parsed.success) return { ok: false };
  return { ok: await setReservationStatus(restaurant.id, parsed.data.reservationId, parsed.data.status) };
}

const newReservation = z.object({
  guestName: z.string().trim().min(1).max(80),
  phone: z.string().max(30),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  partySize: z.coerce.number().int().min(1).max(100),
  notes: z.string().max(300),
});

export type NewReservationResult =
  { ok: true; table: string | null } | { ok: false; error: string; alternatives: string[] };

/**
 * Réservation saisie par l'équipe. Elle suit les mêmes règles que celles de l'agent vocal (horaires de
 * service, durée, table la plus petite qui convient) : les deux ne peuvent pas se marcher dessus.
 */
export async function createReservationAction(raw: unknown): Promise<NewReservationResult> {
  const user = await requireUser();
  const membership = await getUserRestaurant(user.id);
  const restaurant = membership ? await getAgentRestaurant(membership.id) : null;
  if (!restaurant) return { ok: false, error: "Aucun restaurant rattaché à votre compte.", alternatives: [] };

  const parsed = newReservation.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Renseignez au moins le nom, la date, l'heure et le nombre de personnes.",
      alternatives: [],
    };
  }
  const { guestName, date, time, partySize, notes } = parsed.data;
  const phone = toE164(parsed.data.phone);
  if (phone === undefined) {
    return { ok: false, error: "Numéro non reconnu. Exemple : 06 12 34 56 78.", alternatives: [] };
  }

  // Les messages de la bibliothèque s'adressent à l'agent vocal : ici, on parle à l'équipe.
  const { settings } = restaurant;
  const check = checkRequest(settings, { date, time, partySize }, new Date());
  if (!check.ok) {
    const messages = {
      invalid: "Date, heure ou nombre de personnes invalide.",
      past: "Ce créneau est déjà passé, ou commence dans moins de dix minutes.",
      too_far: "Les réservations se prennent jusqu'à 90 jours à l'avance.",
      closed: `Le restaurant ne prend pas de réservation à cette heure-là (services : ${describeHours(settings)}).`,
      too_large: `Au-delà de ${settings.maxPartySize} personnes, relevez d'abord la limite dans Réglages.`,
    };
    return {
      ok: false,
      error: messages[check.code],
      alternatives: check.code === "closed" ? nearbyTimes(settings, date, time) : [],
    };
  }

  const result = await createReservation(
    restaurant,
    { date, time, partySize, guestName, phone, notes: notes.trim() || null },
    { source: "staff", callId: null },
  );
  if (!result.ok) {
    return {
      ok: false,
      error: `Aucune table libre pour ${partySize} personne${partySize > 1 ? "s" : ""} à cette heure-là.`,
      alternatives: result.alternatives,
    };
  }
  return { ok: true, table: result.reservation.tableLabel };
}
