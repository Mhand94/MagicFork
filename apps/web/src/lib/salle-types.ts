/** Types partagés serveur / navigateur du plan de salle (dates sérialisées en ISO 8601). */

export type TableStatusValue = "free" | "occupied";
export type TableEventKind = "table_occupied" | "table_freed" | "people_changed";

export type SalleTable = {
  id: string;
  label: string;
  seats: number | null;
  status: TableStatusValue;
  people: number;
  occupiedSince: string | null;
  updatedAt: string | null;
};

export type SalleEvent = {
  id: number;
  tableId: string;
  type: TableEventKind;
  people: number;
  createdAt: string;
};

export type SalleCamera = {
  id: string;
  name: string;
  lastSeenAt: string | null;
};

export type SalleSnapshot = {
  tables: SalleTable[];
  events: SalleEvent[];
  cameras: SalleCamera[];
};

/** Messages poussés en temps réel (Server-Sent Events). */
export type SalleRealtimeMessage =
  | {
      kind: "status";
      data: {
        tableId: string;
        status: TableStatusValue;
        previousStatus: TableStatusValue | null;
        people: number;
        occupiedSince: string | null;
        updatedAt: string;
      };
    }
  | { kind: "event"; data: SalleEvent }
  | { kind: "camera"; data: SalleCamera };

/** Au-delà de ce délai sans signal, la caméra est considérée hors ligne. */
export const CAMERA_OFFLINE_AFTER_MS = 90_000;
