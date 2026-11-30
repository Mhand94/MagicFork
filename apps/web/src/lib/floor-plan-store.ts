import "server-only";

import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { diningTables, restaurants, tableStatus } from "@/db/schema";
import { type FloorPlan, floorPlanSchema } from "@/lib/floor-plan";
import type { SalleTable, TableService } from "@/lib/salle-types";
import { cleanService } from "@/lib/table-service";

/**
 * Lecture et écriture du plan de salle et des tables.
 * L'appelant DOIT avoir vérifié que l'utilisateur est membre du restaurant (voir les Server Actions
 * de src/app/dashboard/live/actions.ts) : chaque requête est en plus bornée au restaurant donné.
 */

export type StoreResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === "23505";

export async function getFloorPlan(restaurantId: string): Promise<FloorPlan | null> {
  const [row] = await db
    .select({ floorPlan: restaurants.floorPlan })
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);
  const parsed = floorPlanSchema.safeParse(row?.floorPlan);
  return parsed.success ? parsed.data : null;
}

export async function saveFloorPlan(restaurantId: string, plan: FloorPlan | null) {
  await db.update(restaurants).set({ floorPlan: plan }).where(eq(restaurants.id, restaurantId));
}

/** Prochain nom libre de la forme « T7 ». */
async function nextLabel(restaurantId: string) {
  const rows = await db
    .select({ label: diningTables.label })
    .from(diningTables)
    .where(eq(diningTables.restaurantId, restaurantId));
  const taken = new Set(rows.map((row) => row.label));
  let index = rows.length + 1;
  while (taken.has(`T${index}`)) index += 1;
  return `T${index}`;
}

/** Ajoute une table (sans caméra) et son état « libre ». */
export async function createTable(restaurantId: string, seats: number): Promise<StoreResult<SalleTable>> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const label = await nextLabel(restaurantId);
    try {
      const table = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(diningTables)
          .values({ restaurantId, label, seats })
          .returning({ id: diningTables.id });
        if (!row) throw new Error("Insertion de la table sans résultat.");
        await tx.insert(tableStatus).values({ tableId: row.id, restaurantId });
        return row;
      });
      return {
        ok: true,
        data: {
          id: table.id,
          label,
          name: null,
          seats,
          cameraId: null,
          serverId: null,
          status: "free",
          people: 0,
          occupiedSince: null,
          updatedAt: null,
          service: null,
        },
      };
    } catch (error) {
      // Deux ajouts simultanés ont pu choisir le même nom : on réessaie avec le suivant.
      if (!isUniqueViolation(error)) throw error;
    }
  }
  return { ok: false, error: "Impossible d'ajouter la table pour l'instant. Réessayez." };
}

/**
 * Modifie le nom affiché et le nombre de couverts.
 * Le nom technique (`label`) ne change jamais : c'est lui que le service vision utilise.
 */
export async function updateTable(
  restaurantId: string,
  tableId: string,
  changes: { name?: string | null | undefined; seats?: number | undefined },
): Promise<StoreResult> {
  const values: { name?: string | null; seats?: number } = {};
  if (changes.name !== undefined) values.name = changes.name?.trim() || null;
  if (changes.seats !== undefined) values.seats = changes.seats;
  if (Object.keys(values).length === 0) return { ok: true, data: undefined };

  const updated = await db
    .update(diningTables)
    .set(values)
    .where(and(eq(diningTables.id, tableId), eq(diningTables.restaurantId, restaurantId)))
    .returning({ id: diningTables.id });
  return updated.length > 0 ? { ok: true, data: undefined } : { ok: false, error: "Table introuvable." };
}

/** Supprime une table ajoutée à la main. Une table suivie par une caméra ne se supprime pas ici. */
export async function deleteTable(restaurantId: string, tableId: string): Promise<StoreResult> {
  const [table] = await db
    .select({ cameraId: diningTables.cameraId })
    .from(diningTables)
    .where(and(eq(diningTables.id, tableId), eq(diningTables.restaurantId, restaurantId)))
    .limit(1);
  if (!table) return { ok: false, error: "Table introuvable." };
  if (table.cameraId) {
    return {
      ok: false,
      error: "Cette table est suivie par une caméra : elle ne peut pas être supprimée ici.",
    };
  }
  await db
    .delete(diningTables)
    .where(and(eq(diningTables.id, tableId), eq(diningTables.restaurantId, restaurantId)));
  return { ok: true, data: undefined };
}

/** Enregistre les informations de service d'une table (null pour les effacer). */
export async function setTableService(
  restaurantId: string,
  tableId: string,
  service: TableService | null,
): Promise<StoreResult<TableService | null>> {
  const cleaned = service ? cleanService(service) : null;
  const updated = await db
    .update(tableStatus)
    .set({ service: cleaned })
    .where(and(eq(tableStatus.tableId, tableId), eq(tableStatus.restaurantId, restaurantId)))
    .returning({ tableId: tableStatus.tableId });
  return updated.length > 0 ? { ok: true, data: cleaned } : { ok: false, error: "Table introuvable." };
}
