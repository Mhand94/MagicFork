import assert from "node:assert/strict";
import { test } from "node:test";

import { mergeNotices, type Notice } from "./notice-types.ts";

const notice = (id: string, at: string, extra: Partial<Notice> = {}): Notice => ({
  id,
  kind: "reservation",
  live: false,
  title: id,
  body: "",
  href: "/dashboard",
  at,
  ...extra,
});

test("les nouveautés passent devant, de la plus récente à la plus ancienne", () => {
  const merged = mergeNotices(
    [notice("a", "2026-12-01T10:00:00Z")],
    [notice("b", "2026-12-01T10:05:00Z"), notice("c", "2026-12-01T10:02:00Z")],
  );
  assert.deepEqual(
    merged.map((entry) => entry.id),
    ["b", "c", "a"],
  );
});

test("un appel en cours reste en tête, et son texte suit la conversation", () => {
  const call = notice("call:1", "2026-12-01T09:00:00Z", { kind: "call", live: true, body: "Bonjour" });
  const first = mergeNotices([notice("a", "2026-12-01T10:00:00Z")], [call]);
  assert.equal(first[0]?.id, "call:1");

  const second = mergeNotices(first, [{ ...call, body: "Une table pour quatre" }]);
  assert.equal(second.length, 2);
  assert.equal(second[0]?.body, "Une table pour quatre");
});

test("un appel terminé garde sa ligne, avec son résultat", () => {
  const live = notice("call:1", "2026-12-01T09:00:00Z", { kind: "call", live: true });
  const ended = notice("call:1", "2026-12-01T09:04:00Z", {
    kind: "call",
    title: "Appel terminé : réservation prise",
  });
  const merged = mergeNotices([live], [ended]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0]?.live, false);
  assert.equal(merged[0]?.title, "Appel terminé : réservation prise");
});

test("un appel en cours que le serveur ne renvoie plus est marqué terminé", () => {
  const live = notice("call:1", "2026-12-01T09:00:00Z", {
    kind: "call",
    live: true,
    title: "L'agent vocal est en ligne",
  });
  const merged = mergeNotices([live], []);
  assert.equal(merged[0]?.live, false);
  assert.equal(merged[0]?.title, "Appel terminé");
});

test("la liste est bornée", () => {
  const many = Array.from({ length: 30 }, (_, index) =>
    notice(`n${index}`, `2026-12-01T10:${String(index).padStart(2, "0")}:00Z`),
  );
  assert.equal(mergeNotices([], many, 20).length, 20);
});
