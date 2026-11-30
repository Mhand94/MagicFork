"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { spokenTime } from "@/lib/reservation-rules";

import styles from "../pages.module.css";
import { createReservationAction, type NewReservationResult } from "./actions";

type Failure = Extract<NewReservationResult, { ok: false }>;

/**
 * Réservation saisie par l'équipe (client au comptoir, appel repris à la main). Le formulaire reste
 * replié tant qu'on n'en a pas besoin ; la table est choisie automatiquement, comme pour l'agent vocal.
 */
export function NewReservation({
  today,
  prefill,
  startOpen,
}: {
  /** Date du jour au restaurant (AAAA-MM-JJ). */
  today: string;
  prefill: { name: string; phone: string };
  startOpen: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [time, setTime] = useState("20:00");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    startTransition(async () => {
      const result = await createReservationAction({
        guestName: String(data.get("guestName") ?? ""),
        phone: String(data.get("phone") ?? ""),
        date: String(data.get("date") ?? ""),
        time,
        partySize: String(data.get("partySize") ?? ""),
        notes: String(data.get("notes") ?? ""),
      });
      if (!result.ok) {
        setFailure(result);
        return;
      }
      setFailure(null);
      setDone(result.table ? `Réservation enregistrée, table ${result.table}.` : "Réservation enregistrée.");
      setOpen(false);
      form.reset();
      router.refresh();
    });
  };

  if (!open) {
    return (
      <div className={styles.toolbar}>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonPrimary}`}
          onClick={() => {
            setDone(null);
            setOpen(true);
          }}
        >
          Nouvelle réservation
        </button>
        {done ? (
          <span className={styles.notice} role="status">
            {done}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <section className={styles.card} aria-label="Nouvelle réservation">
      <header className={styles.cardHead}>
        <h2 className={styles.cardTitle}>Nouvelle réservation</h2>
        <span className={styles.muted}>La table est choisie automatiquement.</span>
      </header>
      <form className={`${styles.form} ${styles.cardBody}`} onSubmit={submit}>
        <div className={styles.formGrid}>
          <label className={styles.formField} data-span="2">
            <span className={styles.formLabel}>Nom</span>
            <input
              className={styles.input}
              name="guestName"
              defaultValue={prefill.name}
              maxLength={80}
              required
              autoFocus
              autoComplete="off"
            />
          </label>
          <label className={styles.formField} data-span="2">
            <span className={styles.formLabel}>Téléphone (facultatif)</span>
            <input
              className={styles.input}
              name="phone"
              type="tel"
              inputMode="tel"
              defaultValue={prefill.phone}
              placeholder="06 12 34 56 78"
              autoComplete="off"
            />
          </label>
          <label className={styles.formField}>
            <span className={styles.formLabel}>Date</span>
            <input
              className={styles.input}
              name="date"
              type="date"
              defaultValue={today}
              min={today}
              required
            />
          </label>
          <label className={styles.formField}>
            <span className={styles.formLabel}>Heure</span>
            <input
              className={styles.input}
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
              step={900}
              required
            />
          </label>
          <label className={styles.formField}>
            <span className={styles.formLabel}>Personnes</span>
            <input
              className={styles.input}
              name="partySize"
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              defaultValue={2}
              required
            />
          </label>
          <label className={styles.formField} data-span="4">
            <span className={styles.formLabel}>Note (facultatif)</span>
            <input
              className={styles.input}
              name="notes"
              maxLength={300}
              placeholder="Anniversaire, allergie, chaise haute…"
              autoComplete="off"
            />
          </label>
        </div>

        {failure ? (
          <div className={styles.formError} role="alert">
            <p className={styles.rowError}>{failure.error}</p>
            {failure.alternatives.length > 0 ? (
              <p className={styles.alternatives}>
                <span className={styles.muted}>Créneaux possibles ce jour-là :</span>
                {failure.alternatives.map((alternative) => (
                  <button
                    key={alternative}
                    type="button"
                    className={styles.button}
                    onClick={() => {
                      setTime(alternative);
                      setFailure(null);
                    }}
                  >
                    {spokenTime(alternative)}
                  </button>
                ))}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className={styles.toolbar}>
          <button type="submit" className={`${styles.button} ${styles.buttonPrimary}`} disabled={pending}>
            Enregistrer la réservation
          </button>
          <button type="button" className={styles.button} disabled={pending} onClick={() => setOpen(false)}>
            Annuler
          </button>
        </div>
      </form>
    </section>
  );
}
