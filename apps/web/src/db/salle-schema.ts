import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import type { CameraLayout, FloorPlan } from "@/lib/floor-plan";
import type { AgentSettings } from "@/lib/reservation-rules";
import type { TableService } from "@/lib/salle-types";

import { user } from "./auth-schema";

/**
 * Module « Vision des tables ».
 *
 * Sécurité (équivalent des règles RLS) :
 * - lecture : uniquement via src/lib/salle.ts, qui vérifie que l'utilisateur est membre du restaurant ;
 * - écriture de table_status / table_events / cameras.last_seen_at : uniquement par l'API d'ingestion
 *   /api/vision/*, authentifiée par la clé secrète de la caméra (stockée hachée).
 * - temps réel : triggers PostgreSQL → NOTIFY « salle » (migration 0002).
 */

export const memberRole = pgEnum("member_role", ["owner", "staff"]);
export const tableState = pgEnum("table_state", ["free", "occupied"]);
export const tableEventType = pgEnum("table_event_type", ["table_occupied", "table_freed", "people_changed"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
};

export const restaurants = pgTable("restaurants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  /** Plan de salle (position des tables, murs, bar…) : voir src/lib/floor-plan.ts. */
  floorPlan: jsonb("floor_plan").$type<FloorPlan>(),
  /** Numéro de téléphone du restaurant (format E.164) : c'est lui qui relie un appel entrant au restaurant. */
  phoneNumber: text("phone_number").unique(),
  /** Réglages de l'agent téléphonique (horaires, durée d'une réservation…) ; null : valeurs par défaut. */
  agentSettings: jsonb("agent_settings").$type<Partial<AgentSettings>>(),
  ...timestamps,
});

export const restaurantMembers = pgTable(
  "restaurant_members",
  {
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: memberRole("role").default("staff").notNull(),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.restaurantId, table.userId] }),
    index("restaurant_members_user_id_idx").on(table.userId),
  ],
);

export const cameras = pgTable(
  "cameras",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** SHA-256 (hex) de la clé secrète de la caméra : la clé elle-même n'est jamais stockée. */
    apiKeyHash: text("api_key_hash").notNull().unique(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    /** Zones des tables dans l'image de la caméra, transmises par le service vision. */
    layout: jsonb("layout").$type<CameraLayout>(),
    ...timestamps,
  },
  (table) => [index("cameras_restaurant_id_idx").on(table.restaurantId)],
);

/**
 * Serveurs du restaurant. Chaque table peut être attribuée à un serveur : l'ensemble de ses tables
 * forme son « carré ».
 */
export const servers = pgTable(
  "servers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Couleur du carré sur le plan (hexadécimal). */
    color: text("color").notNull(),
    ...timestamps,
  },
  (table) => [index("servers_restaurant_id_idx").on(table.restaurantId)],
);

export const diningTables = pgTable(
  "dining_tables",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    /** Nom technique, utilisé par le service vision (zones.json) : il ne change pas. */
    label: text("label").notNull(),
    /** Nom affiché, modifiable par l'équipe (null : on affiche le nom technique). */
    name: text("name"),
    seats: integer("seats"),
    /** Caméra qui filme la table (facultatif) : sert à regrouper le plan de salle par caméra. */
    cameraId: uuid("camera_id").references(() => cameras.id, { onDelete: "set null" }),
    /** Serveur à qui la table est attribuée (son carré) ; null : table sans serveur attitré. */
    serverId: uuid("server_id").references(() => servers.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (table) => [
    unique("dining_tables_restaurant_label_unique").on(table.restaurantId, table.label),
    index("dining_tables_restaurant_id_idx").on(table.restaurantId),
    index("dining_tables_camera_id_idx").on(table.cameraId),
    check("dining_tables_seats_positive", sql`${table.seats} is null or ${table.seats} > 0`),
  ],
);

export const tableStatus = pgTable(
  "table_status",
  {
    tableId: uuid("table_id")
      .primaryKey()
      .references(() => diningTables.id, { onDelete: "cascade" }),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    status: tableState("status").default("free").notNull(),
    people: integer("people").default(0).notNull(),
    occupiedSince: timestamp("occupied_since", { withTimezone: true }),
    /** Informations de service saisies par l'équipe (étape, client, serveur…), effacées à la libération. */
    service: jsonb("service").$type<TableService>(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("table_status_restaurant_id_idx").on(table.restaurantId),
    check("table_status_people_range", sql`${table.people} >= 0 and ${table.people} <= 100`),
  ],
);

export const tableEvents = pgTable(
  "table_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    tableId: uuid("table_id")
      .notNull()
      .references(() => diningTables.id, { onDelete: "cascade" }),
    type: tableEventType("type").notNull(),
    people: integer("people").default(0).notNull(),
    /** Heure à laquelle l'événement s'est produit (fournie par le service vision). */
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("table_events_restaurant_created_idx").on(table.restaurantId, table.createdAt.desc()),
    index("table_events_table_id_idx").on(table.tableId),
  ],
);

export type TableStateValue = (typeof tableState.enumValues)[number];
export type TableEventTypeValue = (typeof tableEventType.enumValues)[number];
