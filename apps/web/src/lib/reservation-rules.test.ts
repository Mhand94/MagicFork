import assert from "node:assert/strict";
import { test } from "node:test";

import {
  checkRequest,
  DEFAULT_AGENT_SETTINGS,
  describeHours,
  nearbyTimes,
  overlaps,
  phoneKey,
  pickTable,
  spokenDate,
  spokenTime,
  utcToZoned,
  zonedToUtc,
} from "./reservation-rules.ts";

const settings = DEFAULT_AGENT_SETTINGS;
// Lundi 30 novembre 2026, 10 h à Paris (UTC+1).
const now = new Date("2026-11-30T09:00:00Z");

test("heure de Paris vers UTC, hiver et été", () => {
  assert.equal(zonedToUtc("2026-12-05", "20:30")?.toISOString(), "2026-12-05T19:30:00.000Z");
  assert.equal(zonedToUtc("2026-07-14", "20:30")?.toISOString(), "2026-07-14T18:30:00.000Z");
});

test("dates et heures invalides refusées", () => {
  assert.equal(zonedToUtc("2026-02-30", "20:00"), null);
  assert.equal(zonedToUtc("2026-12-05", "25:00"), null);
  assert.equal(zonedToUtc("demain", "20:00"), null);
});

test("UTC vers heure de Paris, avec le jour de la semaine", () => {
  assert.deepEqual(utcToZoned(new Date("2026-12-05T19:30:00Z")), {
    date: "2026-12-05",
    time: "20:30",
    weekday: 6,
  });
  // 23 h 30 UTC un dimanche d'été : déjà lundi 1 h 30 à Paris.
  assert.deepEqual(utcToZoned(new Date("2026-07-12T23:30:00Z")), {
    date: "2026-07-13",
    time: "01:30",
    weekday: 1,
  });
});

test("formulations parlées", () => {
  assert.equal(spokenDate("2026-12-05"), "samedi 5 décembre 2026");
  assert.equal(spokenDate("2026-12-01"), "mardi 1er décembre 2026");
  assert.equal(spokenTime("20:30"), "20 h 30");
  assert.equal(spokenTime("12:00"), "12 h");
  assert.equal(describeHours(settings), "tous les jours de 12 h à 14 h 30 et de 19 h à 22 h 30");
});

test("demande recevable pendant un service", () => {
  const check = checkRequest(settings, { date: "2026-12-05", time: "20:30", partySize: 4 }, now);
  assert.equal(check.ok, true);
  assert.equal(check.ok && check.startsAt.toISOString(), "2026-12-05T19:30:00.000Z");
});

test("demandes refusées : hors service, passé, trop loin, trop grande tablée", () => {
  const code = (request: { date: string; time: string; partySize: number }) => {
    const check = checkRequest(settings, request, now);
    return check.ok ? "ok" : check.code;
  };
  assert.equal(code({ date: "2026-12-05", time: "16:00", partySize: 2 }), "closed");
  // 22 h 15 : après la dernière réservation (22 h).
  assert.equal(code({ date: "2026-12-05", time: "22:15", partySize: 2 }), "closed");
  assert.equal(code({ date: "2026-12-05", time: "22:00", partySize: 2 }), "ok");
  assert.equal(code({ date: "2026-11-29", time: "20:00", partySize: 2 }), "past");
  assert.equal(code({ date: "2027-06-01", time: "20:00", partySize: 2 }), "too_far");
  assert.equal(code({ date: "2026-12-05", time: "20:00", partySize: 20 }), "too_large");
  assert.equal(code({ date: "2026-12-05", time: "20:00", partySize: 0 }), "invalid");
});

test("jour de fermeture", () => {
  const closedMonday = {
    ...settings,
    openingHours: [{ days: [2, 3, 4, 5, 6, 7], open: "19:00", close: "22:30" }],
  };
  const check = checkRequest(closedMonday, { date: "2026-12-07", time: "20:00", partySize: 2 }, now);
  assert.equal(check.ok, false);
  assert.match(check.ok ? "" : check.message, /fermé le lundi 7 décembre/);
  assert.equal(describeHours(closedMonday), "du mardi au dimanche de 19 h à 22 h 30");
});

test("horaires voisins proposés uniquement pendant un service", () => {
  assert.deepEqual(nearbyTimes(settings, "2026-12-05", "20:00"), [
    "19:30",
    "20:30",
    "19:00",
    "21:00",
    "21:30",
  ]);
  assert.deepEqual(nearbyTimes(settings, "2026-12-05", "19:00"), ["19:30", "20:00", "20:30"]);
});

test("choix de la plus petite table libre suffisante", () => {
  const tables = [
    { id: "a", label: "T8", seats: 8 },
    { id: "b", label: "T2", seats: 2 },
    { id: "c", label: "T4", seats: 4 },
    { id: "d", label: "T1", seats: 4 },
  ];
  assert.equal(pickTable(tables, 2, new Set())?.id, "b");
  assert.equal(pickTable(tables, 3, new Set())?.id, "d");
  assert.equal(pickTable(tables, 3, new Set(["d", "c"]))?.id, "a");
  assert.equal(pickTable(tables, 10, new Set()), null);
});

test("chevauchement de deux réservations", () => {
  const eight = Date.parse("2026-12-05T19:00:00Z");
  assert.equal(overlaps(eight, 105, eight + 90 * 60_000, 105), true);
  assert.equal(overlaps(eight, 105, eight + 105 * 60_000, 105), false);
});

test("comparaison des numéros de téléphone", () => {
  assert.equal(phoneKey("06 12 34 56 78"), phoneKey("+33 6 12 34 56 78"));
  assert.notEqual(phoneKey("06 12 34 56 78"), phoneKey("06 12 34 56 79"));
});
