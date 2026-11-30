"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { NOTICES_SOUND_KEY } from "@/lib/notice-types";
import { subscribeSalle } from "@/lib/salle-stream";
import type { SalleRealtimeMessage, SalleSnapshot } from "@/lib/salle-types";

import { useSalleStoreApi } from "./salle-provider";
import { playChime } from "./sound";

/** Le son se règle à un seul endroit pour tout le tableau de bord : le volet de notifications. */
function soundEnabled() {
  try {
    return window.localStorage.getItem(NOTICES_SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Abonnement temps réel de l'onglet Caméra (connexion partagée), avec resynchronisation après coupure. */
export function useSalleRealtime(restaurantId: string) {
  const store = useSalleStoreApi();
  const router = useRouter();

  useEffect(() => {
    const resync = async () => {
      const response = await fetch(`/api/salle/snapshot?restaurant=${encodeURIComponent(restaurantId)}`, {
        cache: "no-store",
      });
      if (response.ok) store.getState().replaceSnapshot((await response.json()) as SalleSnapshot);
    };

    // Une table qui se remplit s'entend ; elle se voit dans l'image et dans les dernières détections.
    const notifyOccupied = (message: Extract<SalleRealtimeMessage, { kind: "status" }>) => {
      const { status, previousStatus } = message.data;
      if (status !== "occupied" || previousStatus === "occupied") return;
      if (soundEnabled()) playChime();
    };

    return subscribeSalle(restaurantId, {
      onReady: (reconnected) => {
        store.getState().setConnection("live");
        // Après une coupure, des changements ont pu être manqués : on recharge l'état complet.
        if (reconnected) void resync();
      },
      onMessage: (message) => {
        if (message.kind === "status") notifyOccupied(message);
        store.getState().applyMessage(message);
      },
      onError: () => store.getState().setConnection("reconnecting"),
      onUnauthorized: () => router.replace("/login"),
    });
  }, [restaurantId, store, router]);
}
