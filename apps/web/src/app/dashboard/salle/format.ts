import type { TableEventKind } from "@/lib/salle-types";

export function formatPeople(count: number) {
  return `${count} ${count > 1 ? "personnes" : "personne"}`;
}

/** « moins d'une minute », « 12 min », « 1 h 05 ». */
export function formatElapsed(fromIso: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(fromIso).getTime()) / 60_000));
  if (minutes < 1) return "moins d'une minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${String(minutes % 60).padStart(2, "0")}`;
}

const timeFormatter = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function formatTime(iso: string) {
  return timeFormatter.format(new Date(iso));
}

export function describeEvent(type: TableEventKind, label: string, people: number) {
  switch (type) {
    case "table_occupied":
      return `Table ${label} occupée · ${formatPeople(people)}`;
    case "table_freed":
      return `Table ${label} libérée`;
    case "people_changed":
      return `Table ${label} · ${formatPeople(people)}`;
  }
}
