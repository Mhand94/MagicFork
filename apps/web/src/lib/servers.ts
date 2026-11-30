import "server-only";

import { and, asc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { diningTables, servers } from "@/db/schema";
import { SERVER_COLORS, type Server } from "@/lib/server-types";

/**
 * Serveurs et carrés de tables.
 * L'appelant DOIT avoir vérifié que l'utilisateur est membre du restaurant (voir les Server Actions
 * de src/app/dashboard/serveurs/actions.ts) : chaque requête est en plus bornée au restaurant donné.
 */

export async function listServers(restaurantId: string): Promise<Server[]> {
  return db
    .select({ id: servers.id, name: servers.name, color: servers.color })
    .from(servers)
    .where(eq(servers.restaurantId, restaurantId))
    .orderBy(asc(servers.createdAt));
}

/** Ajoute un serveur, avec la première couleur que personne n'utilise encore. */
export async function createServer(restaurantId: string, name: string): Promise<Server> {
  const existing = await listServers(restaurantId);
  const used = new Set(existing.map((server) => server.color));
  const color =
    SERVER_COLORS.find((candidate) => !used.has(candidate)) ??
    SERVER_COLORS[existing.length % SERVER_COLORS.length]!;
  const [row] = await db
    .insert(servers)
    .values({ restaurantId, name, color })
    .returning({ id: servers.id, name: servers.name, color: servers.color });
  if (!row) throw new Error("Insertion du serveur sans résultat.");
  return row;
}

export async function updateServer(
  restaurantId: string,
  serverId: string,
  changes: { name?: string | undefined; color?: string | undefined },
) {
  const values: { name?: string; color?: string } = {};
  if (changes.name !== undefined) values.name = changes.name;
  if (changes.color !== undefined) values.color = changes.color;
  if (Object.keys(values).length === 0) return true;
  const updated = await db
    .update(servers)
    .set(values)
    .where(and(eq(servers.id, serverId), eq(servers.restaurantId, restaurantId)))
    .returning({ id: servers.id });
  return updated.length > 0;
}

/** Supprime un serveur ; ses tables redeviennent sans serveur attitré. */
export async function deleteServer(restaurantId: string, serverId: string) {
  const deleted = await db
    .delete(servers)
    .where(and(eq(servers.id, serverId), eq(servers.restaurantId, restaurantId)))
    .returning({ id: servers.id });
  return deleted.length > 0;
}

/**
 * Attribue des tables à un serveur (ou les libère, avec `serverId` null).
 * Une table n'a qu'un serveur : l'attribuer la retire du carré précédent.
 */
export async function assignTables(restaurantId: string, tableIds: string[], serverId: string | null) {
  if (tableIds.length === 0) return true;
  if (serverId) {
    // Le serveur doit appartenir au même restaurant que les tables.
    const [owner] = await db
      .select({ id: servers.id })
      .from(servers)
      .where(and(eq(servers.id, serverId), eq(servers.restaurantId, restaurantId)))
      .limit(1);
    if (!owner) return false;
  }
  await db
    .update(diningTables)
    .set({ serverId })
    .where(and(eq(diningTables.restaurantId, restaurantId), inArray(diningTables.id, tableIds)));
  return true;
}
