import "server-only";

import { clientHref } from "@/lib/client-key";
import { spokenDate, spokenTime, utcToZoned } from "@/lib/reservation-rules";
import { listCalls, reservationsByCall } from "@/lib/reservations";

import type { CallsFeed } from "./actions";

/** Les derniers appels et, pour chacun, la réservation prise pendant l'appel (s'il y en a une). */
export async function callsFeed(restaurantId: string): Promise<CallsFeed> {
  const calls = await listCalls(restaurantId, 50);
  const booked = await reservationsByCall(
    restaurantId,
    calls.map((call) => call.id),
  );
  const links: CallsFeed["links"] = {};
  for (const [callId, reservation] of booked) {
    const local = utcToZoned(new Date(reservation.startsAt));
    links[callId] = {
      guestName: reservation.guestName,
      clientHref: clientHref(reservation.phone, reservation.guestName),
      summary: `${reservation.partySize} pers., ${spokenDate(local.date)} à ${spokenTime(local.time)}`,
    };
  }
  return { calls, links };
}
