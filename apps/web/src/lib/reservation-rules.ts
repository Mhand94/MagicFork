/**
 * Règles de réservation : horaires d'ouverture, fuseau horaire, choix de la table.
 * Module pur (aucun accès à la base, aucun import à l'exécution) : il est utilisé par l'agent
 * téléphonique comme par le tableau de bord, et se teste seul (reservation-rules.test.ts).
 *
 * Toutes les heures échangées avec l'agent sont des heures locales du restaurant (« 2026-12-05 »,
 * « 20:30 ») ; elles sont converties en instants UTC pour la base.
 */

export const TIME_ZONE = "Europe/Paris";

/** Un service : les jours concernés (1 = lundi … 7 = dimanche) et ses heures locales. */
export type ServiceWindow = { days: number[]; open: string; close: string };

export type AgentSettings = {
  openingHours: ServiceWindow[];
  /** Durée pendant laquelle une table réservée est bloquée, en minutes. */
  reservationDurationMin: number;
  /** Dernière prise de réservation avant la fin du service, en minutes. */
  lastSeatingMin: number;
  /** Au-delà, l'agent passe la main à l'équipe (privatisation, grande tablée). */
  maxPartySize: number;
  /** Numéro vers lequel transférer l'appel ; null : l'agent prend un message. */
  staffPhone: string | null;
  address: string | null;
  /** Informations utiles données telles quelles à l'agent (parking, terrasse, menu enfant…). */
  info: string | null;
};

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

export const DEFAULT_AGENT_SETTINGS: AgentSettings = {
  openingHours: [
    { days: EVERY_DAY, open: "12:00", close: "14:30" },
    { days: EVERY_DAY, open: "19:00", close: "22:30" },
  ],
  reservationDurationMin: 105,
  lastSeatingMin: 30,
  maxPartySize: 12,
  staffPhone: null,
  address: null,
  info: null,
};

/* ------------------------------------------------------------------ dates et heures locales */

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

const minutesOf = (time: string) => {
  const match = TIME_PATTERN.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : Number.NaN;
};

const timeOf = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Décalage (ms) du fuseau par rapport à UTC à un instant donné. */
function zoneOffset(instant: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** Instant UTC d'une date et d'une heure locales (« 2026-12-05 », « 20:30 »). null si invalide. */
export function zonedToUtc(date: string, time: string, timeZone = TIME_ZONE): Date | null {
  const day = DATE_PATTERN.exec(date);
  const minutes = minutesOf(time);
  if (!day || Number.isNaN(minutes)) return null;
  const [year, month, dayOfMonth] = [Number(day[1]), Number(day[2]), Number(day[3])];
  const guess = Date.UTC(year, month - 1, dayOfMonth, Math.floor(minutes / 60), minutes % 60);
  // Date inexistante (30 février…) : Date.UTC la décale, on la refuse.
  const check = new Date(guess);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== dayOfMonth) return null;
  // Deux passes : la seconde corrige les abords d'un changement d'heure.
  const first = guess - zoneOffset(guess, timeZone);
  return new Date(guess - zoneOffset(first, timeZone));
}

/** Date, heure et jour de la semaine (1 = lundi … 7 = dimanche) d'un instant, vus du restaurant. */
export function utcToZoned(
  instant: Date,
  timeZone = TIME_ZONE,
): { date: string; time: string; weekday: number } {
  const local = new Date(instant.getTime() + zoneOffset(instant.getTime(), timeZone));
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    date: `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`,
    time: `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`,
    weekday: local.getUTCDay() === 0 ? 7 : local.getUTCDay(),
  };
}

/** Jour de la semaine (1 = lundi … 7 = dimanche) d'une date locale. */
function weekdayOf(date: string) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

const WEEKDAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const MONTHS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

/** « samedi 5 décembre 2026 ». */
export function spokenDate(date: string) {
  const match = DATE_PATTERN.exec(date);
  if (!match) return date;
  const day = Number(match[3]);
  return `${WEEKDAYS[weekdayOf(date) - 1]} ${day === 1 ? "1er" : day} ${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
}

/** « 20 h 30 », « 12 h ». */
export function spokenTime(time: string) {
  const minutes = minutesOf(time);
  if (Number.isNaN(minutes)) return time;
  const rest = minutes % 60;
  return rest === 0
    ? `${Math.floor(minutes / 60)} h`
    : `${Math.floor(minutes / 60)} h ${String(rest).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ horaires */

/** Les services d'un jour donné, triés. */
export function servicesOn(settings: AgentSettings, date: string): ServiceWindow[] {
  const weekday = weekdayOf(date);
  return settings.openingHours
    .filter((window) => window.days.includes(weekday))
    .sort((a, b) => minutesOf(a.open) - minutesOf(b.open));
}

/** Les horaires en une phrase, pour l'agent : « du lundi au dimanche de 12 h à 14 h 30 et de 19 h à 22 h 30 ». */
export function describeHours(settings: AgentSettings) {
  const byDays = new Map<string, string[]>();
  for (const window of [...settings.openingHours].sort((a, b) => minutesOf(a.open) - minutesOf(b.open))) {
    const days = [...window.days].sort((a, b) => a - b);
    const consecutive = days.every((day, index) => index === 0 || day === days[index - 1]! + 1);
    const key =
      days.length === 7
        ? "tous les jours"
        : consecutive && days.length > 2
          ? `du ${WEEKDAYS[days[0]! - 1]} au ${WEEKDAYS[days.at(-1)! - 1]}`
          : `le ${days.map((day) => WEEKDAYS[day - 1]).join(", ")}`;
    byDays.set(key, [
      ...(byDays.get(key) ?? []),
      `de ${spokenTime(window.open)} à ${spokenTime(window.close)}`,
    ]);
  }
  if (byDays.size === 0) return "horaires non renseignés";
  return [...byDays].map(([days, hours]) => `${days} ${hours.join(" et ")}`).join(" ; ");
}

/** Vrai si l'heure tombe dans un service du jour, assez tôt pour être servi. */
function isBookable(settings: AgentSettings, date: string, minutes: number) {
  return servicesOn(settings, date).some(
    (window) =>
      minutes >= minutesOf(window.open) && minutes <= minutesOf(window.close) - settings.lastSeatingMin,
  );
}

export type RequestCheck =
  | { ok: true; startsAt: Date }
  | { ok: false; code: "invalid" | "past" | "too_far" | "closed" | "too_large"; message: string };

const MAX_DAYS_AHEAD = 90;

/**
 * Vérifie qu'une demande est recevable, indépendamment des tables libres : date et heure valides,
 * dans le futur, pendant un service, pour un nombre de personnes que l'agent peut traiter.
 * Les messages sont rédigés pour l'agent : ils lui disent quoi faire ensuite.
 */
export function checkRequest(
  settings: AgentSettings,
  request: { date: string; time: string; partySize: number },
  now: Date,
): RequestCheck {
  const startsAt = zonedToUtc(request.date, request.time);
  if (!startsAt || !Number.isInteger(request.partySize) || request.partySize < 1) {
    return {
      ok: false,
      code: "invalid",
      message:
        "Date, heure ou nombre de personnes invalide. Redemande-les au client (date AAAA-MM-JJ, heure HH:MM).",
    };
  }
  if (request.partySize > settings.maxPartySize) {
    return {
      ok: false,
      code: "too_large",
      message: `Au-delà de ${settings.maxPartySize} personnes, la réservation se fait avec l'équipe. Propose de transférer l'appel ou de prendre un message.`,
    };
  }
  if (startsAt.getTime() < now.getTime() + 10 * 60_000) {
    return {
      ok: false,
      code: "past",
      message: `Ce créneau est déjà passé ou trop proche (nous sommes le ${spokenDate(utcToZoned(now).date)}, il est ${spokenTime(utcToZoned(now).time)}). Demande une autre date ou une autre heure.`,
    };
  }
  if (startsAt.getTime() > now.getTime() + MAX_DAYS_AHEAD * 86_400_000) {
    return {
      ok: false,
      code: "too_far",
      message: `Les réservations s'ouvrent ${MAX_DAYS_AHEAD} jours à l'avance au maximum. Propose une date plus proche.`,
    };
  }
  if (!isBookable(settings, request.date, minutesOf(request.time))) {
    const services = servicesOn(settings, request.date);
    return {
      ok: false,
      code: "closed",
      message:
        services.length === 0
          ? `Le restaurant est fermé le ${spokenDate(request.date)}. Propose un autre jour.`
          : `Pas de service à ${spokenTime(request.time)} le ${spokenDate(request.date)}. Ce jour-là : ${services
              .map(
                (window) =>
                  `de ${spokenTime(window.open)} à ${spokenTime(timeOf(minutesOf(window.close) - settings.lastSeatingMin))}`,
              )
              .join(" et ")} (dernière réservation). Propose un de ces horaires.`,
    };
  }
  return { ok: true, startsAt };
}

/** Horaires voisins à proposer quand le créneau demandé est complet (même jour, pendant un service). */
export function nearbyTimes(settings: AgentSettings, date: string, time: string): string[] {
  const base = minutesOf(time);
  if (Number.isNaN(base)) return [];
  return [-30, 30, -60, 60, 90, -90]
    .map((offset) => base + offset)
    .filter((minutes) => minutes >= 0 && minutes < 24 * 60 && isBookable(settings, date, minutes))
    .map(timeOf);
}

/* ------------------------------------------------------------------ tables */

export type BookableTable = { id: string; label: string; seats: number | null };

const UNKNOWN_SEATS = 4;

/** La plus petite table libre qui convient : on ne bloque pas une table de huit pour deux personnes. */
export function pickTable<T extends BookableTable>(
  tables: T[],
  partySize: number,
  busy: ReadonlySet<string>,
): T | null {
  const fitting = tables
    .filter((table) => !busy.has(table.id) && (table.seats ?? UNKNOWN_SEATS) >= partySize)
    .sort(
      (a, b) =>
        (a.seats ?? UNKNOWN_SEATS) - (b.seats ?? UNKNOWN_SEATS) ||
        a.label.localeCompare(b.label, "fr", { numeric: true }),
    );
  return fitting[0] ?? null;
}

/** Deux réservations se chevauchent-elles ? (instants en ms, durées en minutes) */
export function overlaps(startA: number, durationA: number, startB: number, durationB: number) {
  return startA < startB + durationB * 60_000 && startB < startA + durationA * 60_000;
}

/** Numéro de téléphone réduit à ses chiffres significatifs, pour comparer « 06 12… » et « +33 6 12… ». */
export function phoneKey(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : digits;
}
