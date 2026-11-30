"use client";

import type { SalleRealtimeMessage } from "@/lib/salle-types";

/**
 * Connexion temps réel (Server-Sent Events) partagée par restaurant.
 * La barre latérale et la page Salle s'y abonnent toutes les deux : une seule connexion par onglet.
 */

export type SalleStreamListener = {
  onMessage?: (message: SalleRealtimeMessage) => void;
  /** `reconnected` vaut vrai après une coupure : des changements ont pu être manqués. */
  onReady?: (reconnected: boolean) => void;
  onError?: () => void;
  onUnauthorized?: () => void;
};

type Channel = { source: EventSource; listeners: Set<SalleStreamListener>; connectedOnce: boolean };

const KINDS = ["status", "event", "camera"] as const;
const channels = new Map<string, Channel>();

function open(restaurantId: string): Channel {
  const source = new EventSource(`/api/salle/stream?restaurant=${encodeURIComponent(restaurantId)}`);
  const channel: Channel = { source, listeners: new Set(), connectedOnce: false };

  source.addEventListener("ready", () => {
    const reconnected = channel.connectedOnce;
    channel.connectedOnce = true;
    for (const listener of channel.listeners) listener.onReady?.(reconnected);
  });

  for (const kind of KINDS) {
    source.addEventListener(kind, (event) => {
      const message = {
        kind,
        data: JSON.parse((event as MessageEvent<string>).data),
      } as SalleRealtimeMessage;
      for (const listener of channel.listeners) listener.onMessage?.(message);
    });
  }

  source.addEventListener("unauthorized", () => {
    source.close();
    channels.delete(restaurantId);
    for (const listener of channel.listeners) listener.onUnauthorized?.();
  });

  source.onerror = () => {
    for (const listener of channel.listeners) listener.onError?.();
  };

  channels.set(restaurantId, channel);
  return channel;
}

/** S'abonne au flux du restaurant. Renvoie la fonction de désabonnement. */
export function subscribeSalle(restaurantId: string, listener: SalleStreamListener) {
  const channel = channels.get(restaurantId) ?? open(restaurantId);
  channel.listeners.add(listener);

  // Connexion déjà établie par un autre abonné : on le signale tout de suite au nouveau venu.
  if (channel.connectedOnce && channel.source.readyState === EventSource.OPEN) {
    queueMicrotask(() => listener.onReady?.(false));
  }

  return () => {
    channel.listeners.delete(listener);
    if (channel.listeners.size === 0) {
      channel.source.close();
      channels.delete(restaurantId);
    }
  };
}
