import "server-only";

import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  type CallOutcomeValue,
  calls,
  diningTables,
  type ReservationStatusValue,
  reservations,
  restaurants,
  type TranscriptLine,
} from "@/db/schema";
import {
  type AgentSettings,
  checkRequest,
  DEFAULT_AGENT_SETTINGS,
  nearbyTimes,
  overlaps,
  phoneKey,
  pickTable,
  utcToZoned,
  zonedToUtc,
} from "@/lib/reservation-rules";

/**
 * Réservations et journal des appels.
 * L'appelant DOIT avoir établi le restaurant concerné (membre connecté, ou numéro appelé dont la
 * requête Twilio est signée) : chaque requête est en plus bornée à ce restaurant.
 */

/** Statuts qui bloquent une table. */
const BLOCKING: ReservationStatusValue[] = ["confirmed", "seated"];

export type Reservation = {
  id: string;
  tableId: string | null;
  tableLabel: string | null;
  guestName: string;
  phone: string | null;
  partySize: number;
  startsAt: string;
  durationMin: number;
  status: ReservationStatusValue;
  source: "phone_agent" | "staff";
  notes: string | null;
  /** Appel pendant lequel l'agent vocal a pris la réservation (null si saisie par l'équipe). */
  callId: string | null;
};

export type AgentRestaurant = {
  id: string;
  name: string;
  phoneNumber: string | null;
  settings: AgentSettings;
};

/* ------------------------------------------------------------------ restaurant et réglages */

function resolveSettings(stored: Partial<AgentSettings> | null): AgentSettings {
  const settings = { ...DEFAULT_AGENT_SETTINGS, ...stored };
  // Des horaires vides ou mal formés ne doivent pas rendre le restaurant injoignable.
  if (!Array.isArray(settings.openingHours) || settings.openingHours.length === 0) {
    settings.openingHours = DEFAULT_AGENT_SETTINGS.openingHours;
  }
  return settings;
}

const restaurantColumns = {
  id: restaurants.id,
  name: restaurants.name,
  phoneNumber: restaurants.phoneNumber,
  agentSettings: restaurants.agentSettings,
};

const toAgentRestaurant = (row: {
  id: string;
  name: string;
  phoneNumber: string | null;
  agentSettings: Partial<AgentSettings> | null;
}): AgentRestaurant => ({
  id: row.id,
  name: row.name,
  phoneNumber: row.phoneNumber,
  settings: resolveSettings(row.agentSettings),
});

export async function getAgentRestaurant(restaurantId: string): Promise<AgentRestaurant | null> {
  const [row] = await db
    .select(restaurantColumns)
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);
  return row ? toAgentRestaurant(row) : null;
}

/**
 * Restaurant auquel appartient le numéro appelé. Tant qu'un seul restaurant existe et qu'aucun
 * numéro n'est enregistré, c'est lui qui répond : pas de configuration à faire pour démarrer.
 */
export async function getRestaurantByPhone(calledNumber: string): Promise<AgentRestaurant | null> {
  const [match] = await db
    .select(restaurantColumns)
    .from(restaurants)
    .where(eq(restaurants.phoneNumber, calledNumber))
    .limit(1);
  if (match) return toAgentRestaurant(match);

  const all = await db.select(restaurantColumns).from(restaurants).limit(2);
  return all.length === 1 && all[0] && !all[0].phoneNumber ? toAgentRestaurant(all[0]) : null;
}

/* ------------------------------------------------------------------ disponibilités */

type Executor = Pick<typeof db, "select">;

/** Tables du restaurant et identifiants de celles qui sont prises sur le créneau. */
async function loadOccupancy(executor: Executor, restaurantId: string, startsAt: Date, durationMin: number) {
  const dayBefore = new Date(startsAt.getTime() - 12 * 3_600_000);
  const dayAfter = new Date(startsAt.getTime() + 12 * 3_600_000);
  const [tables, booked] = await Promise.all([
    executor
      .select({ id: diningTables.id, label: diningTables.label, seats: diningTables.seats })
      .from(diningTables)
      .where(eq(diningTables.restaurantId, restaurantId)),
    executor
      .select({
        tableId: reservations.tableId,
        startsAt: reservations.startsAt,
        durationMin: reservations.durationMin,
      })
      .from(reservations)
      .where(
        and(
          eq(reservations.restaurantId, restaurantId),
          inArray(reservations.status, BLOCKING),
          gte(reservations.startsAt, dayBefore),
          lt(reservations.startsAt, dayAfter),
        ),
      ),
  ]);
  const busyAt = (start: Date) =>
    new Set(
      booked
        .filter(
          (entry) =>
            entry.tableId &&
            overlaps(start.getTime(), durationMin, entry.startsAt.getTime(), entry.durationMin),
        )
        .map((entry) => entry.tableId as string),
    );
  return { tables, busyAt };
}

export type Availability =
  | { available: true; startsAt: Date; table: { id: string; label: string; seats: number | null } }
  | { available: false; message: string; alternatives: string[] };

/**
 * Une table est-elle libre pour ce créneau ? Sinon : la raison, rédigée pour l'agent, et les
 * horaires voisins où il reste de la place.
 */
export async function findAvailability(
  restaurant: AgentRestaurant,
  request: { date: string; time: string; partySize: number },
  now = new Date(),
  executor: Executor = db,
): Promise<Availability> {
  const check = checkRequest(restaurant.settings, request, now);
  if (!check.ok) return { available: false, message: check.message, alternatives: [] };

  const duration = restaurant.settings.reservationDurationMin;
  const { tables, busyAt } = await loadOccupancy(executor, restaurant.id, check.startsAt, duration);
  const table = pickTable(tables, request.partySize, busyAt(check.startsAt));
  if (table) return { available: true, startsAt: check.startsAt, table };

  if (!tables.some((entry) => (entry.seats ?? 4) >= request.partySize)) {
    return {
      available: false,
      message: `Aucune table ne peut accueillir ${request.partySize} personnes. Propose de transférer l'appel à l'équipe ou de prendre un message.`,
      alternatives: [],
    };
  }

  const alternatives = nearbyTimes(restaurant.settings, request.date, request.time).filter((time) => {
    const start = zonedToUtc(request.date, time);
    return (
      start !== null &&
      start.getTime() > now.getTime() + 10 * 60_000 &&
      pickTable(tables, request.partySize, busyAt(start)) !== null
    );
  });
  return {
    available: false,
    message:
      alternatives.length > 0
        ? "Complet à cette heure-là. Propose au client un des horaires voisins encore libres."
        : "Complet à cette heure-là et aux horaires voisins. Propose un autre jour ou un autre service.",
    alternatives: alternatives.slice(0, 3),
  };
}

/* ------------------------------------------------------------------ réservations */

export type ReservationInput = {
  date: string;
  time: string;
  partySize: number;
  guestName: string;
  phone: string | null;
  notes: string | null;
};

export type CreateResult =
  { ok: true; reservation: Reservation } | { ok: false; message: string; alternatives: string[] };

/**
 * Crée la réservation et lui attribue une table. La disponibilité est revérifiée au moment
 * d'écrire, sous verrou : deux appels simultanés ne peuvent pas obtenir la même table.
 */
export async function createReservation(
  restaurant: AgentRestaurant,
  input: ReservationInput,
  origin: { source: "phone_agent" | "staff"; callId: string | null },
  now = new Date(),
): Promise<CreateResult> {
  const guestName = input.guestName.trim();
  if (!guestName) {
    return {
      ok: false,
      message: "Il manque le nom du client. Demande-le avant de réserver.",
      alternatives: [],
    };
  }

  return db.transaction(async (tx) => {
    // Un seul écrivain à la fois par restaurant, le temps de la transaction.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${restaurant.id}))`);

    const availability = await findAvailability(restaurant, input, now, tx);
    if (!availability.available) {
      return { ok: false as const, message: availability.message, alternatives: availability.alternatives };
    }

    const [row] = await tx
      .insert(reservations)
      .values({
        restaurantId: restaurant.id,
        tableId: availability.table.id,
        guestName,
        phone: input.phone?.trim() || null,
        partySize: input.partySize,
        startsAt: availability.startsAt,
        durationMin: restaurant.settings.reservationDurationMin,
        source: origin.source,
        notes: input.notes?.trim() || null,
        callId: origin.callId,
      })
      .returning();
    if (!row) throw new Error("Insertion de la réservation sans résultat.");

    return {
      ok: true as const,
      reservation: toReservation({ ...row, tableLabel: availability.table.label }),
    };
  });
}

const toReservation = (row: {
  id: string;
  tableId: string | null;
  tableLabel: string | null;
  guestName: string;
  phone: string | null;
  partySize: number;
  startsAt: Date;
  durationMin: number;
  status: ReservationStatusValue;
  source: "phone_agent" | "staff";
  notes: string | null;
  callId: string | null;
}): Reservation => ({
  id: row.id,
  tableId: row.tableId,
  tableLabel: row.tableLabel,
  guestName: row.guestName,
  phone: row.phone,
  partySize: row.partySize,
  startsAt: row.startsAt.toISOString(),
  durationMin: row.durationMin,
  status: row.status,
  source: row.source,
  notes: row.notes,
  callId: row.callId,
});

const reservationColumns = {
  id: reservations.id,
  tableId: reservations.tableId,
  tableLabel: sql<string | null>`coalesce(${diningTables.name}, ${diningTables.label})`,
  guestName: reservations.guestName,
  phone: reservations.phone,
  partySize: reservations.partySize,
  startsAt: reservations.startsAt,
  durationMin: reservations.durationMin,
  status: reservations.status,
  source: reservations.source,
  notes: reservations.notes,
  callId: reservations.callId,
};

/** Toutes les réservations d'un client (voir `clientKeyOf` dans client-key.ts), de la plus récente à la plus ancienne. */
export async function listClientReservations(
  restaurantId: string,
  clientKey: string,
): Promise<Reservation[]> {
  const rows = await db
    .select(reservationColumns)
    .from(reservations)
    .leftJoin(diningTables, eq(diningTables.id, reservations.tableId))
    .where(
      and(
        eq(reservations.restaurantId, restaurantId),
        sql`coalesce(${reservations.phone}, lower(${reservations.guestName})) = ${clientKey}`,
      ),
    )
    .orderBy(desc(reservations.startsAt))
    .limit(200);
  return rows.map(toReservation);
}

/** Réservations prises pendant ces appels : sert à relier un appel à sa réservation. */
export async function reservationsByCall(restaurantId: string, callIds: string[]) {
  const byCall = new Map<string, Reservation>();
  if (callIds.length === 0) return byCall;
  const rows = await db
    .select(reservationColumns)
    .from(reservations)
    .leftJoin(diningTables, eq(diningTables.id, reservations.tableId))
    .where(and(eq(reservations.restaurantId, restaurantId), inArray(reservations.callId, callIds)));
  for (const row of rows) if (row.callId) byCall.set(row.callId, toReservation(row));
  return byCall;
}

/** Réservations d'une période, de la plus proche à la plus lointaine. */
export async function listReservations(restaurantId: string, from: Date, to: Date): Promise<Reservation[]> {
  const rows = await db
    .select(reservationColumns)
    .from(reservations)
    .leftJoin(diningTables, eq(diningTables.id, reservations.tableId))
    .where(
      and(
        eq(reservations.restaurantId, restaurantId),
        gte(reservations.startsAt, from),
        lt(reservations.startsAt, to),
      ),
    )
    .orderBy(asc(reservations.startsAt));
  return rows.map(toReservation);
}

/**
 * Réservations à venir d'un client, retrouvées par son numéro ou par son nom.
 * Sert à l'agent quand quelqu'un appelle pour modifier ou annuler.
 */
export async function findUpcomingReservations(
  restaurantId: string,
  criteria: { phone: string | null; guestName: string | null },
  now = new Date(),
): Promise<Reservation[]> {
  const upcoming = await listReservations(
    restaurantId,
    new Date(now.getTime() - 2 * 3_600_000),
    new Date(now.getTime() + 120 * 86_400_000),
  );
  const phone = phoneKey(criteria.phone);
  const name = criteria.guestName?.trim().toLocaleLowerCase("fr") ?? "";
  return upcoming.filter(
    (entry) =>
      entry.status === "confirmed" &&
      ((phone.length >= 9 && phoneKey(entry.phone) === phone) ||
        (name.length >= 2 && entry.guestName.toLocaleLowerCase("fr").includes(name))),
  );
}

export async function cancelReservation(
  restaurantId: string,
  reservationId: string,
): Promise<Reservation | null> {
  const [row] = await db
    .update(reservations)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(reservations.id, reservationId),
        eq(reservations.restaurantId, restaurantId),
        eq(reservations.status, "confirmed"),
      ),
    )
    .returning();
  return row ? toReservation({ ...row, tableLabel: null }) : null;
}

/** Change le statut d'une réservation depuis le tableau de bord (arrivée, annulation, absence). */
export async function setReservationStatus(
  restaurantId: string,
  reservationId: string,
  status: ReservationStatusValue,
) {
  const updated = await db
    .update(reservations)
    .set({ status })
    .where(and(eq(reservations.id, reservationId), eq(reservations.restaurantId, restaurantId)))
    .returning({ id: reservations.id });
  return updated.length > 0;
}

/** Prochaine réservation confirmée de chaque table dans les heures qui viennent (pour le plan de salle). */
export async function upcomingByTable(restaurantId: string, now = new Date(), withinMin = 180) {
  const soon = await listReservations(
    restaurantId,
    new Date(now.getTime() - 20 * 60_000),
    new Date(now.getTime() + withinMin * 60_000),
  );
  const byTable = new Map<string, { time: string; guestName: string }>();
  for (const entry of soon) {
    if (entry.status !== "confirmed" || !entry.tableId || byTable.has(entry.tableId)) continue;
    byTable.set(entry.tableId, {
      time: utcToZoned(new Date(entry.startsAt)).time,
      guestName: entry.guestName,
    });
  }
  return byTable;
}

/* ------------------------------------------------------------------ journal des appels */

export type Call = {
  id: string;
  channel: "phone" | "simulator";
  callerPhone: string | null;
  outcome: CallOutcomeValue;
  transcript: TranscriptLine[];
  startedAt: string;
  endedAt: string | null;
  /** Reprise par l'équipe demandée (date ISO), sinon null. */
  takeoverRequestedAt: string | null;
};

const toCall = (row: typeof calls.$inferSelect): Call => ({
  id: row.id,
  channel: row.channel,
  callerPhone: row.callerPhone,
  outcome: row.outcome,
  transcript: row.transcript,
  startedAt: row.startedAt.toISOString(),
  endedAt: row.endedAt ? row.endedAt.toISOString() : null,
  takeoverRequestedAt: row.takeoverRequestedAt ? row.takeoverRequestedAt.toISOString() : null,
});

export async function startCall(input: {
  id: string;
  restaurantId: string;
  channel: "phone" | "simulator";
  callerPhone: string | null;
  greeting: string;
}): Promise<Call> {
  const transcript: TranscriptLine[] = [
    { role: "agent", text: input.greeting, at: new Date().toISOString() },
  ];
  const [row] = await db
    .insert(calls)
    .values({
      id: input.id,
      restaurantId: input.restaurantId,
      channel: input.channel,
      callerPhone: input.callerPhone,
      transcript,
    })
    // Twilio peut rappeler le même webhook (nouvelle tentative) : l'appel n'est créé qu'une fois.
    .onConflictDoNothing()
    .returning();
  if (row) return toCall(row);
  const existing = await getCall(input.restaurantId, input.id);
  if (!existing) throw new Error("Appel introuvable après sa création.");
  return existing;
}

export async function getCall(restaurantId: string, callId: string): Promise<Call | null> {
  const [row] = await db
    .select()
    .from(calls)
    .where(and(eq(calls.id, callId), eq(calls.restaurantId, restaurantId)))
    .limit(1);
  return row ? toCall(row) : null;
}

/** Ajoute un échange à la transcription et met à jour l'issue de l'appel. */
export async function recordTurn(
  restaurantId: string,
  callId: string,
  turn: { caller: string; agent: string; outcome: CallOutcomeValue | null; ended: boolean },
) {
  const at = new Date().toISOString();
  const lines: TranscriptLine[] = [
    { role: "caller", text: turn.caller, at },
    { role: "agent", text: turn.agent, at },
  ];
  await db
    .update(calls)
    .set({
      transcript: sql`${calls.transcript} || ${JSON.stringify(lines)}::jsonb`,
      ...(turn.outcome ? { outcome: turn.outcome } : {}),
      ...(turn.ended ? { endedAt: sql`coalesce(${calls.endedAt}, now())` } : {}),
    })
    .where(and(eq(calls.id, callId), eq(calls.restaurantId, restaurantId)));
}

/** Clôt un appel (raccroché). Un appel où personne n'a parlé est noté « manqué ». */
export async function endCall(callId: string) {
  await db
    .update(calls)
    .set({
      endedAt: sql`coalesce(${calls.endedAt}, now())`,
      outcome: sql`case
        when ${calls.outcome} = 'in_progress' and jsonb_array_length(${calls.transcript}) <= 1 then 'missed'::call_outcome
        when ${calls.outcome} = 'in_progress' then 'information'::call_outcome
        else ${calls.outcome} end`,
    })
    .where(eq(calls.id, callId));
}

export async function listCalls(restaurantId: string, limit = 20): Promise<Call[]> {
  const rows = await db
    .select()
    .from(calls)
    .where(eq(calls.restaurantId, restaurantId))
    .orderBy(desc(calls.startedAt))
    .limit(limit);
  return rows.map(toCall);
}

/* ------------------------------------------------------------------ reprise par l'équipe */

/**
 * Un membre de l'équipe demande à reprendre un appel en cours. La demande est notée dans le journal ;
 * l'agent passe la main dès le tour de parole suivant (ou tout de suite si Twilio peut être joint).
 */
export async function requestTakeover(restaurantId: string, callId: string): Promise<Call | null> {
  const note: TranscriptLine = {
    role: "agent",
    text: "(Reprise de l'appel demandée par l'équipe)",
    at: new Date().toISOString(),
  };
  const [row] = await db
    .update(calls)
    .set({
      takeoverRequestedAt: sql`coalesce(${calls.takeoverRequestedAt}, now())`,
      transcript: sql`${calls.transcript} || ${JSON.stringify([note])}::jsonb`,
    })
    .where(and(eq(calls.id, callId), eq(calls.restaurantId, restaurantId), sql`${calls.endedAt} is null`))
    .returning();
  return row ? toCall(row) : null;
}

/** L'appel a été passé à l'équipe : il est clos côté agent. */
export async function markTransferred(restaurantId: string, callId: string, said: string) {
  const line: TranscriptLine = { role: "agent", text: said, at: new Date().toISOString() };
  await db
    .update(calls)
    .set({
      outcome: "transferred",
      endedAt: sql`coalesce(${calls.endedAt}, now())`,
      transcript: sql`${calls.transcript} || ${JSON.stringify([line])}::jsonb`,
    })
    .where(and(eq(calls.id, callId), eq(calls.restaurantId, restaurantId)));
}

/** Numéros de l'agent : celui du restaurant (appelé par les clients) et celui de l'équipe (transfert). */
export async function saveAgentNumbers(
  restaurantId: string,
  numbers: { phoneNumber: string | null; staffPhone: string | null },
) {
  const [row] = await db
    .select({ agentSettings: restaurants.agentSettings })
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);
  await db
    .update(restaurants)
    .set({
      phoneNumber: numbers.phoneNumber,
      agentSettings: { ...row?.agentSettings, staffPhone: numbers.staffPhone },
    })
    .where(eq(restaurants.id, restaurantId));
}

/** Réglages du restaurant modifiables depuis l'onglet « Réglages » (nom, services, règles de réservation). */
export async function saveRestaurantSettings(
  restaurantId: string,
  changes: {
    name: string;
    openingHours: AgentSettings["openingHours"];
    reservationDurationMin: number;
    maxPartySize: number;
    address: string | null;
    info: string | null;
  },
) {
  const { name, ...settings } = changes;
  const [row] = await db
    .select({ agentSettings: restaurants.agentSettings })
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);
  await db
    .update(restaurants)
    .set({ name, agentSettings: { ...row?.agentSettings, ...settings } })
    .where(eq(restaurants.id, restaurantId));
}
