import type { SalleEvent, SalleTable, ServiceStep } from "@/lib/salle-types";

/**
 * Statut affiché d'une table : l'occupation vient de la caméra (libre / occupée), l'étape du service
 * est saisie par l'équipe et prend alors le pas sur l'occupation.
 */
export type DisplayStatus = "free" | "occupied" | ServiceStep;

export const STATUSES: { id: DisplayStatus; label: string }[] = [
  { id: "free", label: "Libre" },
  { id: "occupied", label: "Occupée" },
  { id: "served", label: "Plats servis" },
  { id: "urgent", label: "À servir en urgence" },
  { id: "reserved", label: "Réservée" },
];

export const STEPS = STATUSES.filter(
  (status): status is { id: ServiceStep; label: string } => status.id !== "free" && status.id !== "occupied",
);

export function displayStatus(table: Pick<SalleTable, "status" | "service">): DisplayStatus {
  // Une étape inconnue (anciennes données) ne compte pas : on retombe sur l'occupation.
  const step = STEPS.find((entry) => entry.id === table.service?.step)?.id;
  return step ?? table.status;
}

export function statusLabel(status: DisplayStatus) {
  return STATUSES.find((entry) => entry.id === status)?.label ?? "";
}

/** Nom affiché d'une table : celui choisi par l'équipe, sinon le nom technique. */
export function tableName(table: Pick<SalleTable, "label" | "name">) {
  return table.name?.trim() || table.label;
}

/** « 55 min », « 1 h 10 ». */
export function formatElapsed(minutes: number) {
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

export function elapsedMinutes(sinceIso: string | null, now: number) {
  if (!sinceIso) return null;
  return Math.max(0, Math.floor((now - new Date(sinceIso).getTime()) / 60_000));
}

// Fuseau explicite : même texte côté serveur et dans le navigateur.
const clock = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

export function formatClock(iso: string) {
  return clock.format(new Date(iso)).replace(":", " h ");
}

export function describeEvent(event: Pick<SalleEvent, "type" | "people">, name: string) {
  const people = `${event.people} personne${event.people > 1 ? "s" : ""}`;
  switch (event.type) {
    case "table_occupied":
      return `Table ${name} occupée · ${people}`;
    case "table_freed":
      return `Table ${name} libérée`;
    case "people_changed":
      return `Table ${name} · ${people}`;
  }
}
