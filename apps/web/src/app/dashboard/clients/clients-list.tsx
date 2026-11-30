"use client";

import Link from "next/link";
import { useState } from "react";

import type { Client } from "@/lib/insights";

import styles from "../pages.module.css";

/** À partir de ce nombre de réservations, le client est signalé comme habitué. */
const REGULAR_FROM = 3;

/** Comparaison sans accents ni majuscules, et sans espaces pour les numéros. */
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Liste des clients, avec une recherche par nom ou par numéro. Les dates arrivent déjà mises en forme. */
export function ClientsList({ clients }: { clients: Client[] }) {
  const [query, setQuery] = useState("");

  if (clients.length === 0) {
    return (
      <div className={styles.empty}>
        <p className={styles.emptyTitle}>Aucun client pour l&apos;instant</p>
        <p className={styles.muted}>
          Dès qu&apos;une réservation est prise, par l&apos;agent vocal ou par l&apos;équipe, la personne
          apparaît ici avec son historique.
        </p>
      </div>
    );
  }

  const needle = normalize(query.trim());
  const digits = needle.replace(/\s/g, "");
  const shown = needle
    ? clients.filter(
        (client) =>
          normalize(client.name).includes(needle) ||
          (digits.length > 0 && (client.phone ?? "").replace(/\s/g, "").includes(digits)),
      )
    : clients;

  return (
    <section className={styles.card}>
      <header className={styles.cardHead}>
        <h2 className={styles.cardTitle}>
          {clients.length} client{clients.length > 1 ? "s" : ""}
        </h2>
        <input
          className={`${styles.input} ${styles.search}`}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Chercher un nom ou un numéro"
          aria-label="Chercher un client par nom ou par numéro"
        />
      </header>

      {shown.length === 0 ? (
        <p className={`${styles.muted} ${styles.cardBody}`} role="status">
          Aucun client ne correspond à « {query.trim()} ».
        </p>
      ) : (
        <table className={styles.dataTable}>
          <thead>
            <tr>
              <th scope="col">Client</th>
              <th scope="col" data-number>
                Réservations
              </th>
              <th scope="col" data-number>
                Couverts
              </th>
              <th scope="col">Dernière venue</th>
              <th scope="col">Prochaine</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((client) => (
              <tr key={client.key}>
                <th scope="row">
                  <Link
                    href={`/dashboard/clients/${encodeURIComponent(client.key)}`}
                    className={`${styles.rowName} ${styles.rowLink}`}
                  >
                    {client.name}
                  </Link>
                  <span className={styles.clientMeta}>
                    <span className={styles.muted}>{client.phone ?? "Sans numéro"}</span>
                    {client.reservations >= REGULAR_FROM ? <span className={styles.tag}>Habitué</span> : null}
                    {client.noShows > 0 ? (
                      <span className={styles.tag} data-status="no_show">
                        {client.noShows} absence{client.noShows > 1 ? "s" : ""}
                      </span>
                    ) : null}
                  </span>
                </th>
                <td data-number>{client.reservations}</td>
                <td data-number>{client.covers}</td>
                <td>{client.lastVisit ?? "—"}</td>
                <td>{client.nextVisit ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
