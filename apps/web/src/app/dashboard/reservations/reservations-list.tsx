"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { ReservationStatusValue } from "@/db/schema";
import { callHref, clientHref, tableHref } from "@/lib/client-key";
import { spokenDate, spokenTime, utcToZoned } from "@/lib/reservation-rules";
import type { Reservation } from "@/lib/reservations";

import styles from "../pages.module.css";
import { setReservationStatusAction } from "./actions";

const STATUS_LABELS: Record<ReservationStatusValue, string> = {
  confirmed: "Confirmée",
  seated: "Arrivée",
  completed: "Terminée",
  cancelled: "Annulée",
  no_show: "Absent",
};

/** Regroupe les réservations par jour (date locale du restaurant), dans l'ordre. */
function byDay(reservations: Reservation[]) {
  const days = new Map<string, Reservation[]>();
  for (const reservation of reservations) {
    const { date } = utcToZoned(new Date(reservation.startsAt));
    days.set(date, [...(days.get(date) ?? []), reservation]);
  }
  return [...days];
}

/** « 3 réservations · 11 couverts » : tout ce qui n'est ni annulé ni absent. */
function dayTotals(entries: Reservation[]) {
  const kept = entries.filter((entry) => entry.status !== "cancelled" && entry.status !== "no_show");
  const covers = kept.reduce((total, entry) => total + entry.partySize, 0);
  return `${kept.length} réservation${kept.length > 1 ? "s" : ""} · ${covers} couvert${covers > 1 ? "s" : ""}`;
}

export function ReservationsList({ reservations, today }: { reservations: Reservation[]; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const change = (reservationId: string, status: ReservationStatusValue) =>
    startTransition(async () => {
      const result = await setReservationStatusAction({ reservationId, status });
      setFailed(result.ok ? null : reservationId);
      if (result.ok) router.refresh();
    });

  if (reservations.length === 0) {
    return (
      <div className={styles.empty}>
        <h2 className={styles.emptyTitle}>Aucune réservation à venir</h2>
        <p className={styles.muted}>
          Les réservations prises par l&apos;agent vocal apparaîtront ici, avec la table qui leur est
          attribuée.
        </p>
      </div>
    );
  }

  const needle = query.trim().toLowerCase();
  const digits = needle.replace(/\s/g, "");
  const shown = needle
    ? reservations.filter(
        (entry) =>
          entry.guestName.toLowerCase().includes(needle) ||
          (digits.length > 0 && (entry.phone ?? "").includes(digits)),
      )
    : reservations;

  return (
    <div className={styles.stack}>
      <input
        className={`${styles.input} ${styles.search}`}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Chercher un nom ou un numéro"
        aria-label="Chercher une réservation par nom ou par numéro"
      />
      {shown.length === 0 ? (
        <p className={styles.muted} role="status">
          Aucune réservation ne correspond à « {query.trim()} ».
        </p>
      ) : null}
      {byDay(shown).map(([date, entries]) => (
        <section key={date} className={styles.card}>
          <header className={styles.cardHead}>
            <h2 className={styles.cardTitle}>{date === today ? "Aujourd'hui" : spokenDate(date)}</h2>
            <span className={styles.muted}>{dayTotals(entries)}</span>
          </header>
          <ul className={styles.rows}>
            {entries.map((entry) => {
              const active = entry.status === "confirmed";
              return (
                <li
                  key={entry.id}
                  className={styles.row}
                  data-muted={entry.status === "cancelled" || entry.status === "no_show" || undefined}
                >
                  <span className={styles.rowTime}>
                    {spokenTime(utcToZoned(new Date(entry.startsAt)).time)}
                  </span>
                  <span className={styles.rowMain}>
                    <Link
                      href={clientHref(entry.phone, entry.guestName)}
                      className={`${styles.rowName} ${styles.rowLink}`}
                    >
                      {entry.guestName}
                    </Link>
                    <span className={styles.muted}>
                      {entry.partySize} pers.
                      {entry.tableId && entry.tableLabel ? (
                        <>
                          {" · "}
                          <Link href={tableHref(entry.tableId)} className={styles.rowLink}>
                            table {entry.tableLabel}
                          </Link>
                        </>
                      ) : (
                        " · sans table"
                      )}
                      {entry.phone ? ` · ${entry.phone}` : ""}
                    </span>
                    {entry.notes ? <span className={styles.rowNote}>{entry.notes}</span> : null}
                  </span>
                  {entry.callId ? (
                    <Link
                      href={callHref(entry.callId)}
                      className={styles.tag}
                      data-source="phone_agent"
                      title="Lire l'appel pendant lequel la réservation a été prise"
                    >
                      Agent vocal
                    </Link>
                  ) : (
                    <span className={styles.tag} data-source={entry.source}>
                      {entry.source === "phone_agent" ? "Agent vocal" : "Équipe"}
                    </span>
                  )}
                  <span className={styles.tag} data-status={entry.status}>
                    {STATUS_LABELS[entry.status]}
                  </span>
                  <span className={styles.rowActions}>
                    {active ? (
                      <>
                        <button
                          type="button"
                          className={styles.button}
                          disabled={pending}
                          onClick={() => change(entry.id, "seated")}
                        >
                          Arrivée
                        </button>
                        <button
                          type="button"
                          className={styles.button}
                          disabled={pending}
                          onClick={() => change(entry.id, "no_show")}
                        >
                          Absent
                        </button>
                        <button
                          type="button"
                          className={`${styles.button} ${styles.buttonDanger}`}
                          disabled={pending}
                          onClick={() => change(entry.id, "cancelled")}
                        >
                          Annuler
                        </button>
                      </>
                    ) : entry.status !== "completed" ? (
                      <button
                        type="button"
                        className={styles.button}
                        disabled={pending}
                        onClick={() => change(entry.id, "confirmed")}
                      >
                        Rétablir
                      </button>
                    ) : null}
                  </span>
                  {failed === entry.id ? (
                    <span className={styles.rowError} role="alert">
                      La modification n&apos;a pas été enregistrée.
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
