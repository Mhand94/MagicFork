import "server-only";

import { EventEmitter } from "node:events";

import { z } from "zod";

import { pgClient } from "@/db";
import { tableServiceSchema } from "@/lib/table-service";
import type { SalleRealtimeMessage } from "@/lib/salle-types";

/**
 * Pont PostgreSQL → navigateurs.
 * Une seule connexion LISTEN par processus serveur, quel que soit le nombre de navigateurs connectés ;
 * les notifications sont ensuite distribuées par restaurant (EventEmitter en mémoire).
 */

const CHANNEL = "salle";

const iso = z.string().transform((value) => new Date(value).toISOString());
const isoOrNull = iso.nullable();

const notificationSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("status"),
    restaurant_id: z.uuid(),
    data: z.object({
      table_id: z.uuid(),
      status: z.enum(["free", "occupied"]),
      previous_status: z.enum(["free", "occupied"]).nullable(),
      people: z.number().int(),
      occupied_since: isoOrNull,
      updated_at: iso,
      service: tableServiceSchema.nullable().default(null),
    }),
  }),
  z.object({
    kind: z.literal("event"),
    restaurant_id: z.uuid(),
    data: z.object({
      id: z.number().int(),
      table_id: z.uuid(),
      type: z.enum(["table_occupied", "table_freed", "people_changed"]),
      people: z.number().int(),
      created_at: iso,
    }),
  }),
  z.object({
    kind: z.literal("camera"),
    restaurant_id: z.uuid(),
    data: z.object({ id: z.uuid(), name: z.string(), last_seen_at: isoOrNull }),
  }),
]);

function toMessage(notification: z.infer<typeof notificationSchema>): SalleRealtimeMessage {
  switch (notification.kind) {
    case "status": {
      const d = notification.data;
      return {
        kind: "status",
        data: {
          tableId: d.table_id,
          status: d.status,
          previousStatus: d.previous_status,
          people: d.people,
          occupiedSince: d.occupied_since,
          updatedAt: d.updated_at,
          service: d.service,
        },
      };
    }
    case "event": {
      const d = notification.data;
      return {
        kind: "event",
        data: { id: d.id, tableId: d.table_id, type: d.type, people: d.people, createdAt: d.created_at },
      };
    }
    case "camera": {
      const d = notification.data;
      return { kind: "camera", data: { id: d.id, name: d.name, lastSeenAt: d.last_seen_at } };
    }
  }
}

type Hub = { emitter: EventEmitter; ready: Promise<unknown> };
const globalForHub = globalThis as unknown as { salleHub?: Hub };

function getHub(): Hub {
  if (globalForHub.salleHub) return globalForHub.salleHub;

  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);

  const ready = pgClient
    .listen(CHANNEL, (payload) => {
      try {
        const notification = notificationSchema.parse(JSON.parse(payload));
        emitter.emit(notification.restaurant_id, toMessage(notification));
      } catch (error) {
        console.error("[realtime] Notification ignorée :", error instanceof Error ? error.message : error);
      }
    })
    .catch((error: unknown) => {
      // Permet une nouvelle tentative au prochain abonnement.
      globalForHub.salleHub = undefined;
      throw error;
    });

  globalForHub.salleHub = { emitter, ready };
  return globalForHub.salleHub;
}

/** S'abonne aux changements d'un restaurant. Renvoie la fonction de désabonnement. */
export async function subscribeToRestaurant(
  restaurantId: string,
  listener: (message: SalleRealtimeMessage) => void,
) {
  const hub = getHub();
  await hub.ready;
  hub.emitter.on(restaurantId, listener);
  return () => {
    hub.emitter.off(restaurantId, listener);
  };
}
