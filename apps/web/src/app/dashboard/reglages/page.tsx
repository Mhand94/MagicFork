import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageLoading } from "@/components/dashboard/page-loading";
import { describeHours } from "@/lib/reservation-rules";
import { getAgentRestaurant } from "@/lib/reservations";
import { getSalleSnapshot, getUserRestaurant } from "@/lib/salle";
import { listServers } from "@/lib/servers";
import { requireUser } from "@/lib/session";

import { agentSetup } from "../agent/setup";
import styles from "../pages.module.css";
import { RestaurantForm } from "./restaurant-form";

export const metadata: Metadata = { title: "Réglages" };

const ROLES: Record<string, string> = { owner: "Propriétaire", manager: "Responsable", staff: "Équipe" };

/**
 * Les réglages, regroupés au même endroit : ce qu'on configure une fois, loin des écrans du service.
 * Chaque bloc résume l'état actuel et mène à l'endroit où il se modifie.
 */
async function Settings() {
  const user = await requireUser();
  const membership = await getUserRestaurant(user.id);
  const restaurant = membership ? await getAgentRestaurant(membership.id) : null;
  if (!membership || !restaurant) {
    return <p className={styles.muted}>Aucun restaurant rattaché à votre compte.</p>;
  }

  const [snapshot, servers] = await Promise.all([
    getSalleSnapshot(membership.id),
    listServers(membership.id),
  ]);
  const setup = agentSetup(restaurant.settings.staffPhone);
  const seats = snapshot.tables.reduce((sum, table) => sum + (table.seats ?? 0), 0);

  return (
    <div className={styles.cards}>
      <section className={styles.card}>
        <header className={styles.cardHead}>
          <h2 className={styles.cardTitle}>Restaurant</h2>
        </header>
        <RestaurantForm
          key={JSON.stringify(restaurant.settings.openingHours)}
          values={{
            name: restaurant.name,
            openingHours: restaurant.settings.openingHours,
            reservationDurationMin: restaurant.settings.reservationDurationMin,
            maxPartySize: restaurant.settings.maxPartySize,
            address: restaurant.settings.address ?? "",
            info: restaurant.settings.info ?? "",
          }}
          summary={
            <dl className={styles.facts}>
              <dt>Nom</dt>
              <dd>{restaurant.name}</dd>
              <dt>Services</dt>
              <dd className={styles.capitalize}>{describeHours(restaurant.settings)}</dd>
              <dt>Durée d&apos;une réservation</dt>
              <dd>{restaurant.settings.reservationDurationMin} minutes</dd>
              <dt>Réservation automatique</dt>
              <dd>Jusqu&apos;à {restaurant.settings.maxPartySize} personnes</dd>
              <dt>Adresse</dt>
              <dd>{restaurant.settings.address ?? "Non renseignée"}</dd>
            </dl>
          }
        />
      </section>

      <section className={styles.card}>
        <header className={styles.cardHead}>
          <h2 className={styles.cardTitle}>Agent vocal</h2>
          <span className={styles.tag} data-status={setup.ready ? "seated" : "no_show"}>
            {setup.ready ? "En service" : "À configurer"}
          </span>
        </header>
        <dl className={styles.facts}>
          <dt>Mise en service</dt>
          <dd>
            {setup.done} étape{setup.done > 1 ? "s" : ""} sur {setup.total}
          </dd>
          <dt>Numéro du restaurant</dt>
          <dd>{restaurant.phoneNumber ?? "Non renseigné"}</dd>
          <dt>Numéro de l&apos;équipe</dt>
          <dd>{restaurant.settings.staffPhone ?? "Non renseigné"}</dd>
        </dl>
        <div className={styles.cardFoot}>
          <Link href="/dashboard/agent/reglages" className={styles.button}>
            Régler l&apos;agent vocal
          </Link>
        </div>
      </section>

      <section className={styles.card}>
        <header className={styles.cardHead}>
          <h2 className={styles.cardTitle}>Salle</h2>
        </header>
        <dl className={styles.facts}>
          <dt>Tables</dt>
          <dd>{snapshot.tables.length}</dd>
          <dt>Couverts</dt>
          <dd>{seats}</dd>
          <dt>Caméras</dt>
          <dd>{snapshot.cameras.length}</dd>
        </dl>
        <div className={styles.cardFoot}>
          <Link href="/dashboard" className={styles.button}>
            Arranger le plan de salle
          </Link>
          <Link href="/dashboard/salle" className={styles.button}>
            Voir les caméras
          </Link>
        </div>
      </section>

      <section className={styles.card}>
        <header className={styles.cardHead}>
          <h2 className={styles.cardTitle}>Équipe</h2>
        </header>
        <dl className={styles.facts}>
          <dt>Serveurs</dt>
          <dd>
            {servers.length === 0 ? "Aucun pour l'instant" : servers.map((server) => server.name).join(", ")}
          </dd>
          <dt>Tables attribuées</dt>
          <dd>
            {snapshot.tables.filter((table) => table.serverId).length} sur {snapshot.tables.length}
          </dd>
        </dl>
        <div className={styles.cardFoot}>
          <Link href="/dashboard/serveurs" className={styles.button}>
            Gérer les serveurs et leurs carrés
          </Link>
        </div>
      </section>

      <section className={styles.card}>
        <header className={styles.cardHead}>
          <h2 className={styles.cardTitle}>Compte</h2>
        </header>
        <dl className={styles.facts}>
          <dt>Adresse</dt>
          <dd>{user.email}</dd>
          <dt>Rôle</dt>
          <dd>{ROLES[membership.role] ?? membership.role}</dd>
        </dl>
        <div className={styles.cardBody}>
          <p className={styles.muted}>Pour vous déconnecter, ouvrez le menu du compte, en bas à gauche.</p>
        </div>
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <h1 className={styles.pageTitle}>Réglages</h1>
        <p className={styles.muted}>Ce qui se configure une fois, à l&apos;écart des écrans du service.</p>
      </header>
      <Suspense fallback={<PageLoading />}>
        <Settings />
      </Suspense>
    </div>
  );
}
