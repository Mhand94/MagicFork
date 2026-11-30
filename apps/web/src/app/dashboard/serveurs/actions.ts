"use server";

import { z } from "zod";

import { getUserRestaurant } from "@/lib/salle";
import { SERVER_COLORS, SERVER_NAME_MAX, type Server } from "@/lib/server-types";
import { assignTables, createServer, deleteServer, updateServer } from "@/lib/servers";
import { requireUser } from "@/lib/session";

/*
 * Actions de l'onglet « Serveurs ». La session et l'appartenance au restaurant sont revérifiées à
 * chaque appel ; le restaurant ne vient jamais de la requête.
 */

const name = z.string().trim().min(1).max(SERVER_NAME_MAX);

async function currentRestaurant() {
  const user = await requireUser();
  return getUserRestaurant(user.id);
}

export type ServerResult = { ok: true; server: Server } | { ok: false; error: string };

export async function createServerAction(raw: unknown): Promise<ServerResult> {
  const restaurant = await currentRestaurant();
  const parsed = z.object({ name }).safeParse(raw);
  if (!restaurant) return { ok: false, error: "Aucun restaurant rattaché à votre compte." };
  if (!parsed.success)
    return { ok: false, error: `Donnez un nom au serveur (${SERVER_NAME_MAX} caractères au plus).` };
  return { ok: true, server: await createServer(restaurant.id, parsed.data.name) };
}

const updateInput = z.object({
  serverId: z.uuid(),
  name: name.optional(),
  color: z.enum(SERVER_COLORS).optional(),
});

export async function updateServerAction(raw: unknown): Promise<{ ok: boolean }> {
  const restaurant = await currentRestaurant();
  const parsed = updateInput.safeParse(raw);
  if (!restaurant || !parsed.success) return { ok: false };
  const { serverId, ...changes } = parsed.data;
  return { ok: await updateServer(restaurant.id, serverId, changes) };
}

export async function deleteServerAction(raw: unknown): Promise<{ ok: boolean }> {
  const restaurant = await currentRestaurant();
  const parsed = z.object({ serverId: z.uuid() }).safeParse(raw);
  if (!restaurant || !parsed.success) return { ok: false };
  return { ok: await deleteServer(restaurant.id, parsed.data.serverId) };
}

const assignInput = z.object({
  tableIds: z.array(z.uuid()).min(1).max(3000),
  serverId: z.uuid().nullable(),
});

/** Attribue des tables à un serveur, ou les libère (`serverId` null). */
export async function assignTablesAction(raw: unknown): Promise<{ ok: boolean }> {
  const restaurant = await currentRestaurant();
  const parsed = assignInput.safeParse(raw);
  if (!restaurant || !parsed.success) return { ok: false };
  return { ok: await assignTables(restaurant.id, parsed.data.tableIds, parsed.data.serverId) };
}
