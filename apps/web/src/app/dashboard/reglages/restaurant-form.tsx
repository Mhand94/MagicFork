"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import type { ServiceWindow } from "@/lib/reservation-rules";

import styles from "../pages.module.css";
import { saveRestaurantSettingsAction } from "./actions";

export type RestaurantValues = {
  name: string;
  openingHours: ServiceWindow[];
  reservationDurationMin: number;
  maxPartySize: number;
  address: string;
  info: string;
};

const DAYS = [
  { id: 1, short: "L", name: "lundi" },
  { id: 2, short: "M", name: "mardi" },
  { id: 3, short: "M", name: "mercredi" },
  { id: 4, short: "J", name: "jeudi" },
  { id: 5, short: "V", name: "vendredi" },
  { id: 6, short: "S", name: "samedi" },
  { id: 7, short: "D", name: "dimanche" },
];

type Service = ServiceWindow & { key: number };

/**
 * Le restaurant : son nom, ses services et ses règles de réservation. Ces réglages changent rarement :
 * ils s'affichent en lecture seule (`summary`), et ne se modifient qu'après « Modifier ».
 */
export function RestaurantForm({ values, summary }: { values: RestaurantValues; summary: React.ReactNode }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [services, setServices] = useState<Service[]>(() =>
    values.openingHours.map((service, index) => ({ ...service, key: index })),
  );
  const [nextKey, setNextKey] = useState(values.openingHours.length);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const patch = (key: number, changes: Partial<ServiceWindow>) =>
    setServices((previous) =>
      previous.map((service) => (service.key === key ? { ...service, ...changes } : service)),
    );

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await saveRestaurantSettingsAction({
        name: String(data.get("name") ?? ""),
        openingHours: services.map(({ days, open, close }) => ({ days, open, close })),
        reservationDurationMin: Number(data.get("reservationDurationMin")),
        maxPartySize: Number(data.get("maxPartySize")),
        address: String(data.get("address") ?? ""),
        info: String(data.get("info") ?? ""),
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setSaved(true);
      setEditing(false);
      router.refresh();
    });
  };

  if (!editing) {
    return (
      <>
        {summary}
        <div className={styles.cardFoot}>
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              setSaved(false);
              setEditing(true);
            }}
          >
            Modifier
          </button>
          {saved ? (
            <span className={styles.notice} role="status">
              Réglages enregistrés. L&apos;agent vocal les applique dès le prochain appel.
            </span>
          ) : null}
        </div>
      </>
    );
  }

  return (
    <form className={`${styles.form} ${styles.cardBody}`} onSubmit={submit}>
      <label className={styles.formField}>
        <span className={styles.formLabel}>Nom du restaurant</span>
        <input className={styles.input} name="name" defaultValue={values.name} maxLength={80} required />
        <span className={styles.muted}>L&apos;agent vocal l&apos;annonce quand il décroche.</span>
      </label>

      <div>
        <span className={styles.formLabel}>Services</span>
        {services.map((service, index) => (
          <div key={service.key} className={styles.service}>
            <div className={styles.days} role="group" aria-label={`Jours du service ${index + 1}`}>
              {DAYS.map((day) => (
                <label key={day.id} className={styles.day} title={day.name}>
                  <input
                    type="checkbox"
                    checked={service.days.includes(day.id)}
                    aria-label={day.name}
                    onChange={(event) =>
                      patch(service.key, {
                        days: event.target.checked
                          ? [...service.days, day.id]
                          : service.days.filter((id) => id !== day.id),
                      })
                    }
                  />
                  {day.short}
                </label>
              ))}
            </div>
            <label className={styles.formField}>
              <span className={styles.muted}>Début</span>
              <input
                className={styles.input}
                type="time"
                value={service.open}
                required
                onChange={(event) => patch(service.key, { open: event.target.value })}
              />
            </label>
            <label className={styles.formField}>
              <span className={styles.muted}>Fin</span>
              <input
                className={styles.input}
                type="time"
                value={service.close}
                required
                onChange={(event) => patch(service.key, { close: event.target.value })}
              />
            </label>
            <button
              type="button"
              className={styles.button}
              disabled={services.length === 1}
              onClick={() => setServices((previous) => previous.filter((entry) => entry.key !== service.key))}
            >
              Retirer
            </button>
          </div>
        ))}
        <div className={styles.toolbar} style={{ marginTop: "calc(var(--u) * 12)" }}>
          <button
            type="button"
            className={styles.button}
            disabled={services.length >= 6}
            onClick={() => {
              setServices((previous) => [
                ...previous,
                { key: nextKey, days: [1, 2, 3, 4, 5, 6, 7], open: "12:00", close: "14:30" },
              ]);
              setNextKey(nextKey + 1);
            }}
          >
            Ajouter un service
          </button>
        </div>
      </div>

      <div className={styles.formGrid}>
        <label className={styles.formField} data-span="2">
          <span className={styles.formLabel}>Durée d&apos;une réservation (minutes)</span>
          <input
            className={styles.input}
            name="reservationDurationMin"
            type="number"
            inputMode="numeric"
            min={15}
            max={600}
            step={5}
            defaultValue={values.reservationDurationMin}
            required
          />
          <span className={styles.muted}>La table reste bloquée pendant ce temps.</span>
        </label>
        <label className={styles.formField} data-span="2">
          <span className={styles.formLabel}>Réservation automatique jusqu&apos;à (personnes)</span>
          <input
            className={styles.input}
            name="maxPartySize"
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            defaultValue={values.maxPartySize}
            required
          />
          <span className={styles.muted}>Au-delà, l&apos;agent passe la main à l&apos;équipe.</span>
        </label>
        <label className={styles.formField} data-span="4">
          <span className={styles.formLabel}>Adresse (facultatif)</span>
          <input className={styles.input} name="address" defaultValue={values.address} maxLength={200} />
        </label>
        <label className={styles.formField} data-span="4">
          <span className={styles.formLabel}>Ce que l&apos;agent peut dire aux clients (facultatif)</span>
          <textarea
            className={styles.input}
            name="info"
            defaultValue={values.info}
            maxLength={1000}
            placeholder="Parking, terrasse, menu enfant, animaux acceptés…"
          />
        </label>
      </div>

      {error ? (
        <p className={styles.rowError} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.toolbar}>
        <button type="submit" className={`${styles.button} ${styles.buttonPrimary}`} disabled={pending}>
          Enregistrer
        </button>
        <button
          type="button"
          className={styles.button}
          disabled={pending}
          onClick={() => {
            setServices(values.openingHours.map((service, index) => ({ ...service, key: index })));
            setError(null);
            setEditing(false);
          }}
        >
          Annuler
        </button>
      </div>
    </form>
  );
}
