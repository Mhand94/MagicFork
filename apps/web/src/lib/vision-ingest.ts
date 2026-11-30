import "server-only";

import { createHash } from "node:crypto";

import { and, eq, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { cameras, diningTables, restaurants, tableEvents, tableStatus } from "@/db/schema";

/**
 * API d'ingestion du service vision (apps/vision).
 * Authentification : en-tête « Authorization: Bearer <clé de la caméra> ».
 * La clé n'est jamais stockée : seule son empreinte SHA-256 est en base.
 */

const MAX_FUTURE_MS = 5 * 60 * 1000;
const MAX_PAST_MS = 7 * 24 * 60 * 60 * 1000;

export async function authenticateCamera(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer (vk_[A-Za-z0-9_-]{20,100})$/.exec(header);
  if (!match) return null;

  const hash = createHash("sha256").update(match[1]!).digest("hex");
  const [camera] = await db
    .select({
      id: cameras.id,
      name: cameras.name,
      restaurantId: cameras.restaurantId,
      restaurantName: restaurants.name,
    })
    .from(cameras)
    .innerJoin(restaurants, eq(restaurants.id, cameras.restaurantId))
    .where(eq(cameras.apiKeyHash, hash))
    .limit(1);
  return camera ?? null;
}

export type AuthenticatedCamera = NonNullable<Awaited<ReturnType<typeof authenticateCamera>>>;

const isoDate = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

const point = z.tuple([z.number().finite(), z.number().finite()]);

export const heartbeatSchema = z.object({
  camera_id: z.uuid().optional(),
  /** Zones des tables dans l'image de la caméra : sert à créer le plan de salle automatiquement. */
  layout: z
    .object({
      resolution: z.tuple([z.number().int().min(1).max(20_000), z.number().int().min(1).max(20_000)]),
      tables: z
        .array(z.object({ label: z.string().trim().min(1).max(50), polygon: z.array(point).min(3).max(64) }))
        .max(200),
    })
    .optional(),
});

export type HeartbeatPayload = z.infer<typeof heartbeatSchema>;

export const eventsPayloadSchema = z.object({
  camera_id: z.uuid().optional(),
  events: z
    .array(
      z.object({
        table: z.string().trim().min(1).max(50),
        type: z.enum(["table_occupied", "table_freed", "people_changed"]),
        people: z.number().int().min(0).max(100),
        occurred_at: isoDate,
        occupied_since: isoDate.nullable().optional(),
      }),
    )
    .min(1)
    .max(200),
});

export type EventsPayload = z.infer<typeof eventsPayloadSchema>;

/** Enregistre la présence de la caméra et renvoie la configuration attendue côté service. */
export async function recordHeartbeat(camera: AuthenticatedCamera, layout?: HeartbeatPayload["layout"]) {
  await db
    .update(cameras)
    .set({
      lastSeenAt: sql`now()`,
      ...(layout ? { layout: { ...layout, updatedAt: new Date().toISOString() } } : {}),
    })
    .where(eq(cameras.id, camera.id));
  const tables = await db
    .select({ label: diningTables.label })
    .from(diningTables)
    .where(eq(diningTables.restaurantId, camera.restaurantId));
  return {
    restaurant: { id: camera.restaurantId, name: camera.restaurantName },
    camera: { id: camera.id, name: camera.name },
    tables: tables.map((table) => table.label).sort(),
  };
}

/** Applique les événements dans l'ordre reçu (une transaction par lot). */
export async function ingestEvents(camera: AuthenticatedCamera, events: EventsPayload["events"]) {
  const now = Date.now();
  const rejected: { index: number; reason: string }[] = [];
  let accepted = 0;

  const labels = [...new Set(events.map((event) => event.table))];
  const tableRows = await db
    .select({ id: diningTables.id, label: diningTables.label })
    .from(diningTables)
    .where(and(eq(diningTables.restaurantId, camera.restaurantId), inArray(diningTables.label, labels)));
  const tableIdByLabel = new Map(tableRows.map((row) => [row.label, row.id]));

  await db.transaction(async (tx) => {
    for (const [index, event] of events.entries()) {
      const tableId = tableIdByLabel.get(event.table);
      if (!tableId) {
        rejected.push({ index, reason: `table « ${event.table} » inconnue pour ce restaurant` });
        continue;
      }
      const occurredAt = event.occurred_at;
      if (occurredAt.getTime() > now + MAX_FUTURE_MS || occurredAt.getTime() < now - MAX_PAST_MS) {
        rejected.push({ index, reason: "horodatage hors limites (vérifiez l'horloge de la machine)" });
        continue;
      }

      const values =
        event.type === "table_freed"
          ? // La table se libère : les informations de service du passage précédent sont effacées.
            { status: "free" as const, people: 0, occupiedSince: null, service: null }
          : {
              status: "occupied" as const,
              people: event.people,
              occupiedSince:
                event.type === "table_occupied"
                  ? (event.occupied_since ?? occurredAt)
                  : sql`coalesce(${tableStatus.occupiedSince}, ${(event.occupied_since ?? occurredAt).toISOString()}::timestamptz)`,
            };

      // Un événement plus ancien que l'état connu (renvoi tardif) ne l'écrase pas.
      await tx
        .insert(tableStatus)
        .values({
          tableId,
          restaurantId: camera.restaurantId,
          status: values.status,
          people: values.people,
          occupiedSince: event.type === "table_freed" ? null : (event.occupied_since ?? occurredAt),
          updatedAt: occurredAt,
        })
        .onConflictDoUpdate({
          target: tableStatus.tableId,
          set: { ...values, updatedAt: occurredAt },
          setWhere: lte(tableStatus.updatedAt, occurredAt),
        });

      await tx.insert(tableEvents).values({
        restaurantId: camera.restaurantId,
        tableId,
        type: event.type,
        people: event.type === "table_freed" ? 0 : event.people,
        createdAt: occurredAt,
      });

      accepted += 1;
    }
  });

  return { accepted, rejected };
}
