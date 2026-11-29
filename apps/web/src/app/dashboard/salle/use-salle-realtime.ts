"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";

import type { SalleRealtimeMessage, SalleSnapshot } from "@/lib/salle-types";

import { formatPeople } from "./format";
import { useSalleStoreApi } from "./salle-provider";
import { playChime } from "./sound";
import { usePreferences } from "./store";

const KINDS = ["status", "event", "camera"] as const;

/** Abonnement Server-Sent Events au plan de salle, avec resynchronisation après reconnexion. */
export function useSalleRealtime(restaurantId: string) {
  const store = useSalleStoreApi();
  const router = useRouter();

  useEffect(() => {
    const query = `restaurant=${encodeURIComponent(restaurantId)}`;
    const source = new EventSource(`/api/salle/stream?${query}`);
    let connectedOnce = false;

    const resync = async () => {
      const response = await fetch(`/api/salle/snapshot?${query}`, { cache: "no-store" });
      if (response.ok) store.getState().replaceSnapshot((await response.json()) as SalleSnapshot);
    };

    const notifyOccupied = (message: Extract<SalleRealtimeMessage, { kind: "status" }>) => {
      const { tableId, status, previousStatus, people } = message.data;
      if (status !== "occupied" || previousStatus === "occupied") return;
      const label = store.getState().tables.find((table) => table.id === tableId)?.label ?? "?";
      toast.info(`Table ${label} occupée · ${formatPeople(people)}`);
      if (usePreferences.getState().soundEnabled) playChime();
    };

    source.addEventListener("ready", () => {
      store.getState().setConnection("live");
      // Après une coupure, des changements ont pu être manqués : on recharge l'état complet.
      if (connectedOnce) void resync();
      connectedOnce = true;
    });

    for (const kind of KINDS) {
      source.addEventListener(kind, (event) => {
        const message = {
          kind,
          data: JSON.parse((event as MessageEvent<string>).data),
        } as SalleRealtimeMessage;
        if (message.kind === "status") notifyOccupied(message);
        store.getState().applyMessage(message);
      });
    }

    source.addEventListener("unauthorized", () => {
      source.close();
      router.replace("/login");
    });

    source.onerror = () => {
      store.getState().setConnection("reconnecting");
    };

    return () => source.close();
  }, [restaurantId, store, router]);
}
