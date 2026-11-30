import { index, integer, pgTable, real, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { restaurants } from "./salle-schema";

/*
 * Module « Avis » : les avis laissés par les clients sur une plateforme (Google pour l'instant).
 * Ils sont recopiés ici à chaque synchronisation : c'est ce qui permet de prévenir l'équipe quand
 * un nouvel avis arrive, et de les afficher sans rappeler la plateforme à chaque page.
 */

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    /** Plateforme d'origine : « google ». */
    source: text("source").notNull(),
    /** Identifiant de l'avis sur la plateforme (ou « count:N » quand seul le compteur a bougé). */
    externalId: text("external_id").notNull(),
    author: text("author"),
    /** Note de 1 à 5 ; null quand la plateforme n'a pas (encore) donné le détail de l'avis. */
    rating: integer("rating"),
    body: text("body"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    /** Moment où Magic Fork a vu l'avis : c'est lui qui déclenche la notification. */
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("reviews_restaurant_external_idx").on(table.restaurantId, table.source, table.externalId),
    index("reviews_restaurant_created_idx").on(table.restaurantId, table.createdAt.desc()),
  ],
);

/** État de la dernière synchronisation des avis d'un restaurant : note moyenne et nombre d'avis. */
export const reviewSources = pgTable("review_sources", {
  restaurantId: uuid("restaurant_id")
    .primaryKey()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  rating: real("rating"),
  count: integer("count"),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
});
