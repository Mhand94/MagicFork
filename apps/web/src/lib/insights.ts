import "server-only";

import { and, desc, eq, gte, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { calls, diningTables, reservations, servers, tableEvents } from "@/db/schema";
import { TIME_ZONE, utcToZoned } from "@/lib/reservation-rules";

/**
 * Fichier clients et rapports, calculés à partir des réservations et des appels déjà enregistrés.
 * L'appelant DOIT avoir vérifié que l'utilisateur est membre du restaurant : chaque requête est en
 * plus bornée au restaurant donné.
 */

/** Horodatage renvoyé par la base au format ISO 8601 (UTC). */
const iso = (value: unknown) =>
  sql<string | null>`to_char(${value} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;

/* ------------------------------------------------------------------ clients */

export type Client = {
  key: string;
  name: string;
  phone: string | null;
  /** Réservations non annulées (passées et à venir). */
  reservations: number;
  covers: number;
  noShows: number;
  lastVisit: string | null;
  nextVisit: string | null;
};

/**
 * Un client par numéro de téléphone (à défaut, par nom) : il n'y a pas de fiche à tenir, le fichier
 * se construit tout seul à mesure que les réservations sont prises.
 */
export async function listClients(restaurantId: string): Promise<Client[]> {
  const key = sql<string>`coalesce(${reservations.phone}, lower(${reservations.guestName}))`;
  const kept = sql`${reservations.status} not in ('cancelled', 'no_show')`;
  return db
    .select({
      key,
      name: sql<string>`(array_agg(${reservations.guestName} order by ${reservations.startsAt} desc))[1]`,
      phone: sql<string | null>`max(${reservations.phone})`,
      reservations: sql<number>`(count(*) filter (where ${reservations.status} <> 'cancelled'))::int`,
      covers: sql<number>`coalesce(sum(${reservations.partySize}) filter (where ${kept}), 0)::int`,
      noShows: sql<number>`(count(*) filter (where ${reservations.status} = 'no_show'))::int`,
      lastVisit: iso(
        sql`max(${reservations.startsAt}) filter (where ${reservations.startsAt} <= now() and ${kept})`,
      ),
      nextVisit: iso(
        sql`min(${reservations.startsAt}) filter (where ${reservations.startsAt} > now() and ${reservations.status} = 'confirmed')`,
      ),
    })
    .from(reservations)
    .where(eq(reservations.restaurantId, restaurantId))
    .groupBy(key)
    .orderBy(desc(sql`max(${reservations.startsAt})`))
    .limit(1000);
}

/* ------------------------------------------------------------------ rapports */

export type Report = {
  days: number;
  reservations: { total: number; covers: number; byAgent: number; noShows: number; cancelled: number };
  calls: { total: number; reservations: number; transferred: number; information: number };
  /** Couverts réservés par jour (jours du restaurant), du plus ancien au plus récent. */
  daily: { date: string; covers: number }[];
  /** Par serveur : son carré actuel, et le nombre de tables qui s'y sont installées sur la période. */
  byServer: { id: string; name: string; color: string; tables: number; seatings: number }[];
  /** Les clients qui ont le plus réservé sur la période. */
  topClients: { key: string; name: string; reservations: number; covers: number }[];
};

const DAILY_DAYS = 14;

/** Décale une date « AAAA-MM-JJ » d'un nombre de jours. */
function shiftDate(date: string, days: number) {
  const shifted = new Date(`${date}T12:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

/** Bilan des `days` derniers jours : réservations, appels de l'agent, couverts par jour. */
export async function getReport(restaurantId: string, days = 30): Promise<Report> {
  const now = new Date();
  const since = new Date(now.getTime() - days * 86_400_000);
  // Le fuseau est écrit en clair (constante du code) : passé en paramètre, la base ne reconnaîtrait pas la
  // même expression dans le SELECT et dans le GROUP BY.
  const day = sql<string>`to_char(${reservations.startsAt} at time zone ${sql.raw(`'${TIME_ZONE}'`)}, 'YYYY-MM-DD')`;
  const today = utcToZoned(now).date;
  const firstDay = shiftDate(today, -(DAILY_DAYS - 1));

  const [[booked], [phoned], perDay, byServer, topClients] = await Promise.all([
    db
      .select({
        total: sql<number>`(count(*) filter (where ${reservations.status} <> 'cancelled'))::int`,
        covers: sql<number>`coalesce(sum(${reservations.partySize}) filter (where ${reservations.status} not in ('cancelled', 'no_show')), 0)::int`,
        byAgent: sql<number>`(count(*) filter (where ${reservations.source} = 'phone_agent' and ${reservations.status} <> 'cancelled'))::int`,
        noShows: sql<number>`(count(*) filter (where ${reservations.status} = 'no_show'))::int`,
        cancelled: sql<number>`(count(*) filter (where ${reservations.status} = 'cancelled'))::int`,
      })
      .from(reservations)
      .where(
        and(
          eq(reservations.restaurantId, restaurantId),
          gte(reservations.startsAt, since),
          lte(reservations.startsAt, now),
        ),
      ),
    db
      .select({
        total: sql<number>`count(*)::int`,
        reservations: sql<number>`(count(*) filter (where ${calls.outcome} = 'reservation_created'))::int`,
        transferred: sql<number>`(count(*) filter (where ${calls.outcome} = 'transferred'))::int`,
        information: sql<number>`(count(*) filter (where ${calls.outcome} = 'information'))::int`,
      })
      .from(calls)
      .where(
        and(eq(calls.restaurantId, restaurantId), eq(calls.channel, "phone"), gte(calls.startedAt, since)),
      ),
    db
      .select({
        date: day,
        covers: sql<number>`coalesce(sum(${reservations.partySize}), 0)::int`,
      })
      .from(reservations)
      .where(
        and(
          eq(reservations.restaurantId, restaurantId),
          sql`${reservations.status} not in ('cancelled', 'no_show')`,
          sql`${day} between ${firstDay} and ${today}`,
        ),
      )
      .groupBy(day),
    db
      .select({
        id: servers.id,
        name: servers.name,
        color: servers.color,
        tables: sql<number>`count(distinct ${diningTables.id})::int`,
        seatings: sql<number>`(count(${tableEvents.id}) filter (where ${tableEvents.type} = 'table_occupied' and ${tableEvents.createdAt} >= ${since.toISOString()}::timestamptz))::int`,
      })
      .from(servers)
      .leftJoin(diningTables, eq(diningTables.serverId, servers.id))
      .leftJoin(tableEvents, eq(tableEvents.tableId, diningTables.id))
      .where(eq(servers.restaurantId, restaurantId))
      .groupBy(servers.id, servers.name, servers.color, servers.createdAt)
      .orderBy(servers.createdAt),
    db
      .select({
        key: sql<string>`coalesce(${reservations.phone}, lower(${reservations.guestName}))`,
        name: sql<string>`(array_agg(${reservations.guestName} order by ${reservations.startsAt} desc))[1]`,
        reservations: sql<number>`count(*)::int`,
        covers: sql<number>`coalesce(sum(${reservations.partySize}), 0)::int`,
      })
      .from(reservations)
      .where(
        and(
          eq(reservations.restaurantId, restaurantId),
          sql`${reservations.status} not in ('cancelled', 'no_show')`,
          gte(reservations.startsAt, since),
          lte(reservations.startsAt, now),
        ),
      )
      .groupBy(sql`coalesce(${reservations.phone}, lower(${reservations.guestName}))`)
      .orderBy(desc(sql`count(*)`), desc(sql`sum(${reservations.partySize})`))
      .limit(5),
  ]);

  const coversByDay = new Map(perDay.map((row) => [row.date, row.covers]));
  return {
    days,
    reservations: booked ?? { total: 0, covers: 0, byAgent: 0, noShows: 0, cancelled: 0 },
    calls: phoned ?? { total: 0, reservations: 0, transferred: 0, information: 0 },
    byServer,
    topClients,
    daily: Array.from({ length: DAILY_DAYS }, (_, index) => {
      const date = shiftDate(firstDay, index);
      return { date, covers: coversByDay.get(date) ?? 0 };
    }),
  };
}
