import { createStore } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type {
  SalleCamera,
  SalleEvent,
  SalleRealtimeMessage,
  SalleSnapshot,
  SalleTable,
} from "@/lib/salle-types";

/**
 * État du plan de salle côté navigateur.
 * Un store par page (créé dans un Provider) : jamais partagé entre requêtes lors du rendu serveur.
 */

const MAX_EVENTS = 20;

export type ConnectionState = "connecting" | "live" | "reconnecting";

export type SalleState = {
  tables: SalleTable[];
  events: SalleEvent[];
  cameras: SalleCamera[];
  connection: ConnectionState;
  replaceSnapshot: (snapshot: SalleSnapshot) => void;
  applyMessage: (message: SalleRealtimeMessage) => void;
  setConnection: (connection: ConnectionState) => void;
};

export type SalleStore = ReturnType<typeof createSalleStore>;

export function createSalleStore(initial: SalleSnapshot) {
  return createStore<SalleState>()((set) => ({
    ...initial,
    connection: "connecting",

    replaceSnapshot: (snapshot) => set({ ...snapshot }),

    setConnection: (connection) => set({ connection }),

    applyMessage: (message) =>
      set((state) => {
        switch (message.kind) {
          case "status":
            return {
              tables: state.tables.map((table) =>
                table.id === message.data.tableId
                  ? {
                      ...table,
                      status: message.data.status,
                      people: message.data.people,
                      occupiedSince: message.data.occupiedSince,
                      updatedAt: message.data.updatedAt,
                    }
                  : table,
              ),
            };
          case "event": {
            if (state.events.some((event) => event.id === message.data.id)) return {};
            const events = [message.data, ...state.events]
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
              .slice(0, MAX_EVENTS);
            return { events };
          }
          case "camera":
            return {
              cameras: state.cameras.map((camera) =>
                camera.id === message.data.id ? { ...camera, ...message.data } : camera,
              ),
            };
        }
      }),
  }));
}

/** Préférences locales (stockées dans le navigateur uniquement). */
type PreferencesState = {
  soundEnabled: boolean;
  setSoundEnabled: (enabled: boolean) => void;
};

export const usePreferences = createStore<PreferencesState>()(
  persist(
    (set) => ({
      soundEnabled: true,
      setSoundEnabled: (soundEnabled) => set({ soundEnabled }),
    }),
    {
      name: "salle-preferences",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
    },
  ),
);
