"use client";

import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { useStore } from "zustand";

import type { SalleSnapshot } from "@/lib/salle-types";

import { createSalleStore, type SalleState, type SalleStore, usePreferences } from "./store";

const SalleStoreContext = createContext<SalleStore | null>(null);

export function SalleProvider({ initial, children }: { initial: SalleSnapshot; children: ReactNode }) {
  const [store] = useState(() => createSalleStore(initial));

  // Les préférences (son) sont lues dans localStorage après le montage : pas d'écart d'hydratation.
  useEffect(() => {
    void usePreferences.persist.rehydrate();
  }, []);

  return <SalleStoreContext value={store}>{children}</SalleStoreContext>;
}

export function useSalleStoreApi() {
  const store = use(SalleStoreContext);
  if (!store) throw new Error("useSalle doit être utilisé dans <SalleProvider>.");
  return store;
}

export function useSalle<T>(selector: (state: SalleState) => T): T {
  return useStore(useSalleStoreApi(), selector);
}

export function useSoundPreference() {
  const soundEnabled = useStore(usePreferences, (state) => state.soundEnabled);
  const setSoundEnabled = useStore(usePreferences, (state) => state.setSoundEnabled);
  return { soundEnabled, setSoundEnabled };
}
