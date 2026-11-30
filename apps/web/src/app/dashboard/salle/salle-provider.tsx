"use client";

import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { useStore } from "zustand";

import type { SalleSnapshot } from "@/lib/salle-types";

import { createSalleStore, type SalleState, type SalleStore } from "./store";

const SalleStoreContext = createContext<SalleStore | null>(null);
const NowContext = createContext<number>(0);

/**
 * Horloge partagée par tous les minuteurs de la page.
 * Elle démarre à l'heure du serveur (`generatedAt`) : le rendu serveur et la première
 * hydratation affichent exactement le même texte, puis elle avance chaque seconde.
 */
function useSharedClock(start: string) {
  const [now, setNow] = useState(() => new Date(start).getTime());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function SalleProvider({ initial, children }: { initial: SalleSnapshot; children: ReactNode }) {
  const [store] = useState(() => createSalleStore(initial));
  const now = useSharedClock(initial.generatedAt);

  return (
    <SalleStoreContext value={store}>
      <NowContext value={now}>{children}</NowContext>
    </SalleStoreContext>
  );
}

export function useSalleStoreApi() {
  const store = use(SalleStoreContext);
  if (!store) throw new Error("useSalle doit être utilisé dans <SalleProvider>.");
  return store;
}

export function useSalle<T>(selector: (state: SalleState) => T): T {
  return useStore(useSalleStoreApi(), selector);
}

/** Heure courante (ms), rafraîchie chaque seconde, identique côté serveur et au premier rendu client. */
export function useNow() {
  return use(NowContext);
}
