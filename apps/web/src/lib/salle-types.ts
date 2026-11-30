import type { CameraLayout } from "@/lib/floor-plan";

/** Types partagés serveur / navigateur du plan de salle (dates sérialisées en ISO 8601). */

export type TableStatusValue = "free" | "occupied";
export type TableEventKind = "table_occupied" | "table_freed" | "people_changed";

/** Étape du service, saisie par l'équipe (la caméra ne connaît que « libre / occupée »). */
export const SERVICE_STEPS = ["served", "urgent", "reserved"] as const;
export type ServiceStep = (typeof SERVICE_STEPS)[number];

/** Informations de service d'une table, saisies par l'équipe. */
export type TableService = {
  step?: ServiceStep | undefined;
  guest?: string | undefined;
  server?: string | undefined;
  /** Dépense en cours, en euros. */
  spend?: number | undefined;
  /** Heure d'arrivée prévue (« 20:45 ») pour une table réservée. */
  reservedAt?: string | undefined;
  note?: string | undefined;
};

export type SalleTable = {
  id: string;
  /** Nom technique (celui du service vision). */
  label: string;
  /** Nom affiché choisi par l'équipe, s'il y en a un. */
  name: string | null;
  seats: number | null;
  /** Caméra qui filme la table (null si aucune). */
  cameraId: string | null;
  /** Serveur à qui la table est attribuée (null si aucun). */
  serverId: string | null;
  status: TableStatusValue;
  people: number;
  occupiedSince: string | null;
  updatedAt: string | null;
  service: TableService | null;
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
  /** Flux MJPEG annoté local (http://127.0.0.1:<port>/stream), null si non configuré. */
  previewUrl: string | null;
  /** Zones des tables dans l'image de la caméra (null tant que le service vision ne les a pas transmises). */
  layout: CameraLayout | null;
};

export type SalleSnapshot = {
  /** Heure du serveur au moment du rendu : point de départ commun des minuteurs (évite les écarts d'hydratation). */
  generatedAt: string;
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
        service: TableService | null;
      };
    }
  | { kind: "event"; data: SalleEvent }
  | { kind: "camera"; data: Pick<SalleCamera, "id" | "name" | "lastSeenAt"> };

/** Au-delà de ce délai sans signal, la caméra est considérée hors ligne. */
export const CAMERA_OFFLINE_AFTER_MS = 90_000;
