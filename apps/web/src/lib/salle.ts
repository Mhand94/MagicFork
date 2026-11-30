import "server-only";

import { and, asc, desc, eq } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db";
import { cameras, diningTables, restaurantMembers, restaurants, tableEvents, tableStatus } from "@/db/schema";
import { env } from "@/lib/env";
import type { SalleSnapshot } from "@/lib/salle-types";

/**
 * Couche d'accès aux données du plan de salle.
 * Toute lecture passe par ici et exige l'appartenance au restaurant
 * (équivalent applicatif de la fonction RLS « is_restaurant_member »).
 */

export async function isRestaurantMember(userId: string, restaurantId: string) {
  const [row] = await db
    .select({ role: restaurantMembers.role })
    .from(restaurantMembers)
    .where(and(eq(restaurantMembers.userId, userId), eq(restaurantMembers.restaurantId, restaurantId)))
    .limit(1);
  return Boolean(row);
}

/** Premier restaurant dont l'utilisateur est membre (un seul restaurant par compte pour l'instant). */
export const getUserRestaurant = cache(async (userId: string) => {
  const [row] = await db
    .select({ id: restaurants.id, name: restaurants.name, role: restaurantMembers.role })
    .from(restaurantMembers)
    .innerJoin(restaurants, eq(restaurants.id, restaurantMembers.restaurantId))
    .where(eq(restaurantMembers.userId, userId))
    .orderBy(asc(restaurantMembers.createdAt))
    .limit(1);
  return row ?? null;
});

const toIso = (value: Date | null) => (value ? value.toISOString() : null);

/** Chargement initial du plan de salle (l'appelant DOIT avoir vérifié l'appartenance). */
export const getSalleSnapshot = cache(async (restaurantId: string): Promise<SalleSnapshot> => {
  const [tableRows, eventRows, cameraRows] = await Promise.all([
    db
      .select({
        id: diningTables.id,
        label: diningTables.label,
        name: diningTables.name,
        seats: diningTables.seats,
        cameraId: diningTables.cameraId,
        serverId: diningTables.serverId,
        status: tableStatus.status,
        people: tableStatus.people,
        occupiedSince: tableStatus.occupiedSince,
        updatedAt: tableStatus.updatedAt,
        service: tableStatus.service,
      })
      .from(diningTables)
      .leftJoin(tableStatus, eq(tableStatus.tableId, diningTables.id))
      .where(eq(diningTables.restaurantId, restaurantId))
      .orderBy(asc(diningTables.label)),
    db
      .select({
        id: tableEvents.id,
        tableId: tableEvents.tableId,
        type: tableEvents.type,
        people: tableEvents.people,
        createdAt: tableEvents.createdAt,
      })
      .from(tableEvents)
      .where(eq(tableEvents.restaurantId, restaurantId))
      .orderBy(desc(tableEvents.createdAt), desc(tableEvents.id))
      .limit(20),
    db
      .select({ id: cameras.id, name: cameras.name, lastSeenAt: cameras.lastSeenAt, layout: cameras.layout })
      .from(cameras)
      .where(eq(cameras.restaurantId, restaurantId))
      .orderBy(asc(cameras.createdAt)),
  ]);

  return {
    generatedAt: new Date().toISOString(),
    tables: tableRows.map((row) => ({
      id: row.id,
      label: row.label,
      name: row.name,
      seats: row.seats,
      cameraId: row.cameraId,
      serverId: row.serverId,
      status: row.status ?? "free",
      people: row.people ?? 0,
      occupiedSince: toIso(row.occupiedSince),
      updatedAt: toIso(row.updatedAt),
      service: row.service ?? null,
    })),
    events: eventRows.map((row) => ({
      id: row.id,
      tableId: row.tableId,
      type: row.type,
      people: row.people,
      createdAt: row.createdAt.toISOString(),
    })),
    // Les aperçus locaux sont associés aux caméras dans leur ordre de création (VISION_PREVIEW_URLS).
    cameras: cameraRows.map((row, index) => ({
      id: row.id,
      name: row.name,
      lastSeenAt: toIso(row.lastSeenAt),
      previewUrl: env.VISION_PREVIEW_URLS[index] ?? null,
      layout: row.layout ?? null,
    })),
  };
});
