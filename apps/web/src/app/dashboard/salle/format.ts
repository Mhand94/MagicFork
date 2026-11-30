import type { TableEventKind } from "@/lib/salle-types";

export function formatPeople(count: number) {
  return `${count} ${count > 1 ? "personnes" : "personne"}`;
}

/** « moins d'une minute », « 12 min », « 1 h 05 », « 3 jours ». */
export function formatElapsed(fromIso: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(fromIso).getTime()) / 60_000));
  if (minutes < 1) return "moins d'une minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours >= 48) return `${Math.floor(hours / 24)} jours`;
  return `${hours} h ${String(minutes % 60).padStart(2, "0")}`;
}

// Fuseau explicite : le serveur et le navigateur affichent la même heure (pas d'écart d'hydratation).
const TIME_ZONE = "Europe/Paris";
const timeFormatter = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});
const dayFormatter = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  timeZone: TIME_ZONE,
});
const dayKeyFormatter = new Intl.DateTimeFormat("fr-CA", { timeZone: TIME_ZONE });

/** Heure d'une détection : « 14:02 » aujourd'hui, « hier 21:00 » ou « 27 nov. 21:00 » avant. */
export function formatEventTime(iso: string, now: number) {
  const date = new Date(iso);
  const time = timeFormatter.format(date);
  const day = dayKeyFormatter.format(date);
  if (day === dayKeyFormatter.format(new Date(now))) return time;
  if (day === dayKeyFormatter.format(new Date(now - 86_400_000))) return `hier ${time}`;
  return `${dayFormatter.format(date)} ${time}`;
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
