import type { Metadata } from "next";
import { Suspense } from "react";

import { PageLoading } from "@/components/dashboard/page-loading";
import { utcToZoned } from "@/lib/reservation-rules";
import { listReservations } from "@/lib/reservations";
import { getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";

import styles from "../pages.module.css";
import { NewReservation } from "./new-reservation";
import { ReservationsList } from "./reservations-list";

export const metadata: Metadata = { title: "Réservations" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/**
 * Réservations à venir (et celles des dernières heures), prises par l'agent vocal ou par l'équipe.
 * `?nouvelle=1&nom=…&tel=…` ouvre le formulaire prérempli (lien depuis la fiche d'un client).
 */
async function Reservations({
  searchParams,
}: {
  searchParams: PageProps<"/dashboard/reservations">["searchParams"];
}) {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);
  if (!restaurant) return <p className={styles.muted}>Aucun restaurant rattaché à votre compte.</p>;

  const query = await searchParams;
  const now = new Date();
  const reservations = await listReservations(
    restaurant.id,
    new Date(now.getTime() - 4 * 3_600_000),
    new Date(now.getTime() + 60 * 86_400_000),
  );
  const today = utcToZoned(now).date;
  return (
    <div className={styles.stack}>
      <NewReservation
        today={today}
        prefill={{ name: first(query.nom).slice(0, 80), phone: first(query.tel).slice(0, 30) }}
        startOpen={first(query.nouvelle) === "1"}
      />
      <ReservationsList reservations={reservations} today={today} />
    </div>
  );
}

export default function ReservationsPage({ searchParams }: PageProps<"/dashboard/reservations">) {
  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <h1 className={styles.pageTitle}>Réservations</h1>
        <p className={styles.muted}>Les 60 prochains jours, du plus proche au plus lointain.</p>
      </header>
      <Suspense fallback={<PageLoading />}>
        <Reservations searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
