import type { Metadata } from "next";
import { Suspense } from "react";

import { PageLoading } from "@/components/dashboard/page-loading";
import { listClients } from "@/lib/insights";
import { utcToZoned } from "@/lib/reservation-rules";
import { getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";

import styles from "../pages.module.css";
import { ClientsList } from "./clients-list";

export const metadata: Metadata = { title: "Clients" };

/** Date du restaurant au format JJ/MM/AAAA. */
function shortDate(instant: string | null) {
  if (!instant) return null;
  const [year, month, day] = utcToZoned(new Date(instant)).date.split("-");
  return `${day}/${month}/${year}`;
}

/** Le fichier clients, construit à partir des réservations. */
async function Clients() {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);
  if (!restaurant) return <p className={styles.muted}>Aucun restaurant rattaché à votre compte.</p>;

  const clients = await listClients(restaurant.id);
  return (
    <ClientsList
      clients={clients.map((client) => ({
        ...client,
        lastVisit: shortDate(client.lastVisit),
        nextVisit: shortDate(client.nextVisit),
      }))}
    />
  );
}

export default function ClientsPage() {
  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <h1 className={styles.pageTitle}>Clients</h1>
        <p className={styles.muted}>
          Le fichier se remplit tout seul : chaque réservation y ajoute ou met à jour un client.
        </p>
      </header>
      <Suspense fallback={<PageLoading />}>
        <Clients />
      </Suspense>
    </div>
  );
}
