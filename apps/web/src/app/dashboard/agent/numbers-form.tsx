"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { saveAgentNumbersAction } from "./actions";
import styles from "./agent.module.css";

/**
 * Les deux numéros de l'agent : celui que les clients appellent (le numéro Twilio du restaurant) et
 * celui de l'équipe, qui sonne quand l'appel est transféré ou repris.
 * Ils changent rarement : ils s'affichent en lecture seule, et ne se modifient qu'après « Modifier ».
 */
export function NumbersForm({
  phoneNumber,
  staffPhone,
}: {
  phoneNumber: string | null;
  staffPhone: string | null;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await saveAgentNumbersAction({
        phoneNumber: String(form.get("phoneNumber") ?? ""),
        staffPhone: String(form.get("staffPhone") ?? ""),
      });
      if (result.ok) {
        setMessage({ text: "Numéros enregistrés." });
        setEditing(false);
        router.refresh();
      } else {
        setMessage({ text: result.error, error: true });
      }
    });
  };

  if (!editing) {
    return (
      <div className={styles.form}>
        <dl className={styles.numbers}>
          <div className={styles.fact}>
            <dt>Numéro de l&apos;équipe</dt>
            <dd className={styles.number} data-empty={!staffPhone || undefined}>
              {staffPhone ?? "Non renseigné"}
            </dd>
            <dd className={styles.muted}>Il sonne quand un appel est repris ou transféré.</dd>
          </div>
          <div className={styles.fact}>
            <dt>Numéro du restaurant</dt>
            <dd className={styles.number} data-empty={!phoneNumber || undefined}>
              {phoneNumber ?? "Non renseigné"}
            </dd>
            <dd className={styles.muted}>Le numéro Twilio que vos clients appellent.</dd>
          </div>
        </dl>
        <div className={styles.composer}>
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              setMessage(null);
              setEditing(true);
            }}
          >
            Modifier
          </button>
          {message ? (
            <span className={styles.notice} role="status">
              {message.text}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.formField}>
        <span className={styles.formLabel}>Numéro de l&apos;équipe</span>
        <input
          className={styles.input}
          name="staffPhone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          defaultValue={staffPhone ?? ""}
          placeholder="06 12 34 56 78"
          autoFocus
        />
        <span className={styles.muted}>
          Il sonne quand un appel est repris ou transféré. Sans lui, l&apos;agent invite à rappeler.
        </span>
      </label>
      <label className={styles.formField}>
        <span className={styles.formLabel}>Numéro du restaurant (celui de l&apos;agent)</span>
        <input
          className={styles.input}
          name="phoneNumber"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          defaultValue={phoneNumber ?? ""}
          placeholder="+33 1 23 45 67 89"
        />
        <span className={styles.muted}>Le numéro Twilio que vos clients appellent.</span>
      </label>
      <div className={styles.composer}>
        <button type="submit" className={`${styles.button} ${styles.buttonPrimary}`} disabled={pending}>
          Enregistrer
        </button>
        <button type="button" className={styles.button} disabled={pending} onClick={() => setEditing(false)}>
          Annuler
        </button>
        {message?.error ? (
          <span className={styles.error} role="status">
            {message.text}
          </span>
        ) : null}
      </div>
    </form>
  );
}
