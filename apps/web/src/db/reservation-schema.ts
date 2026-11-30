import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { diningTables, restaurants } from "./salle-schema";

/**
 * Module « Réservations et agent téléphonique ».
 *
 * Sécurité (équivalent des règles RLS) :
 * - lecture et écriture depuis le tableau de bord : uniquement via src/lib/reservations.ts, après
 *   vérification que l'utilisateur est membre du restaurant ;
 * - écriture par l'agent téléphonique : uniquement depuis les webhooks /api/voice/*, authentifiés par
 *   la signature Twilio, et bornée au restaurant du numéro appelé.
 *
 * Les appels et leur transcription sont des données personnelles : voir docs/agent-vocal/README.md.
 */

export const reservationStatus = pgEnum("reservation_status", [
  "confirmed",
  "seated",
  "completed",
  "cancelled",
  "no_show",
]);
export const reservationSource = pgEnum("reservation_source", ["phone_agent", "staff"]);
export const callChannel = pgEnum("call_channel", ["phone", "simulator"]);
export const callOutcome = pgEnum("call_outcome", [
  "in_progress",
  "reservation_created",
  "reservation_cancelled",
  "transferred",
  "information",
  "missed",
]);

/** Une réplique de la conversation, telle qu'elle a été entendue ou dite. */
export type TranscriptLine = { role: "caller" | "agent"; text: string; at: string };

export const calls = pgTable(
  "calls",
  {
    /** Identifiant de l'appel : le CallSid de Twilio, ou un identifiant généré pour le simulateur. */
    id: text("id").primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    channel: callChannel("channel").notNull(),
    callerPhone: text("caller_phone"),
    outcome: callOutcome("outcome").default("in_progress").notNull(),
    transcript: jsonb("transcript").$type<TranscriptLine[]>().default([]).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** Un membre de l'équipe a demandé à reprendre l'appel : l'agent passe la main au tour suivant. */
    takeoverRequestedAt: timestamp("takeover_requested_at", { withTimezone: true }),
  },
  (table) => [index("calls_restaurant_started_idx").on(table.restaurantId, table.startedAt.desc())],
);

export const reservations = pgTable(
  "reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    /** Table attribuée ; null si la table a été supprimée depuis. */
    tableId: uuid("table_id").references(() => diningTables.id, { onDelete: "set null" }),
    guestName: text("guest_name").notNull(),
    phone: text("phone"),
    partySize: integer("party_size").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    /** Durée pendant laquelle la table est bloquée, en minutes. */
    durationMin: integer("duration_min").notNull(),
    status: reservationStatus("status").default("confirmed").notNull(),
    source: reservationSource("source").notNull(),
    notes: text("notes"),
    /** Appel pendant lequel la réservation a été prise (agent téléphonique). */
    callId: text("call_id").references(() => calls.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("reservations_restaurant_starts_idx").on(table.restaurantId, table.startsAt),
    index("reservations_table_starts_idx").on(table.tableId, table.startsAt),
    check("reservations_party_size_range", sql`${table.partySize} >= 1 and ${table.partySize} <= 100`),
    check("reservations_duration_range", sql`${table.durationMin} >= 15 and ${table.durationMin} <= 600`),
  ],
);

export type ReservationStatusValue = (typeof reservationStatus.enumValues)[number];
export type CallOutcomeValue = (typeof callOutcome.enumValues)[number];
