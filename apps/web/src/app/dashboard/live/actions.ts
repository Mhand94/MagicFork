"use server";

import { z } from "zod";

import { floorPlanSchema } from "@/lib/floor-plan";
import {
  createTable,
  deleteTable,
  saveFloorPlan,
  setTableService,
  type StoreResult,
  updateTable,
} from "@/lib/floor-plan-store";
import { getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";
import { tableServiceSchema } from "@/lib/table-service";

/**
 * Actions de la page « En direct » : plan de salle, tables, informations de service.
 * Chaque action revérifie la session et l'appartenance au restaurant : l'identifiant du restaurant
 * n'est jamais pris dans la requête.
 */

const INVALID = { ok: false, error: "Données invalides." } as const;
const NO_RESTAURANT = { ok: false, error: "Aucun restaurant rattaché à votre compte." } as const;

async function currentRestaurantId() {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);
  return restaurant?.id ?? null;
}

export async function savePlanAction(input: unknown): Promise<StoreResult> {
  const restaurantId = await currentRestaurantId();
  if (!restaurantId) return NO_RESTAURANT;
  const plan = floorPlanSchema.nullable().safeParse(input);
  if (!plan.success) return INVALID;
  await saveFloorPlan(restaurantId, plan.data);
  return { ok: true, data: undefined };
}

export async function createTableAction(input: unknown) {
  const restaurantId = await currentRestaurantId();
  if (!restaurantId) return NO_RESTAURANT;
  const seats = z.number().int().min(1).max(16).safeParse(input);
  if (!seats.success) return INVALID;
  return createTable(restaurantId, seats.data);
}

const updateTableSchema = z.object({
  tableId: z.uuid(),
  name: z.string().trim().max(40).nullable().optional(),
  seats: z.number().int().min(1).max(16).optional(),
});

export async function updateTableAction(input: unknown): Promise<StoreResult> {
  const restaurantId = await currentRestaurantId();
  if (!restaurantId) return NO_RESTAURANT;
  const parsed = updateTableSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  return updateTable(restaurantId, parsed.data.tableId, { name: parsed.data.name, seats: parsed.data.seats });
}

export async function deleteTableAction(input: unknown): Promise<StoreResult> {
  const restaurantId = await currentRestaurantId();
  if (!restaurantId) return NO_RESTAURANT;
  const tableId = z.uuid().safeParse(input);
  if (!tableId.success) return INVALID;
  return deleteTable(restaurantId, tableId.data);
}

const setServiceSchema = z.object({ tableId: z.uuid(), service: tableServiceSchema.nullable() });

export async function setTableServiceAction(input: unknown) {
  const restaurantId = await currentRestaurantId();
  if (!restaurantId) return NO_RESTAURANT;
  const parsed = setServiceSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  return setTableService(restaurantId, parsed.data.tableId, parsed.data.service);
}
