import type { Metadata } from "next";
import { Suspense } from "react";

import { PageLoading } from "@/components/dashboard/page-loading";
import { getFloorPlan } from "@/lib/floor-plan-store";
import { upcomingByTable } from "@/lib/reservations";
import { getSalleSnapshot, getUserRestaurant } from "@/lib/salle";
import { listServers } from "@/lib/servers";
import { requireUser } from "@/lib/session";

import { LiveFloor } from "./live/live-floor";
import styles from "./live/live-floor.module.css";

export const metadata: Metadata = { title: "En direct" };

/** Vue d'ensemble : le plan de salle en direct. */
async function Overview({ searchParams }: { searchParams: PageProps<"/dashboard">["searchParams"] }) {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);

  if (!restaurant) {
    return (
      <section className={styles.notice}>
        <h2>Aucun restaurant rattaché à votre compte</h2>
        <p>En développement, rattachez-le au restaurant de démonstration :</p>
        <pre>
          pnpm db:seed{"\n"}pnpm db:attach-user {user.email}
        </pre>
      </section>
    );
  }

  // Chargement initial (tables, caméras, dernières actions, plan), puis mises à jour en temps réel côté client.
  const [snapshot, plan, reserved, servers, query] = await Promise.all([
    getSalleSnapshot(restaurant.id),
    getFloorPlan(restaurant.id),
    upcomingByTable(restaurant.id),
    listServers(restaurant.id),
    searchParams,
  ]);
  // `?table=…` ouvre le volet de cette table, `?vue=serveurs` l'onglet des carrés (liens des autres onglets).
  const wantedTable = Array.isArray(query.table) ? query.table[0] : query.table;
  // Une table libre qui a une réservation dans les heures qui viennent s'affiche « Réservée ».
  const tables = snapshot.tables.map((table) => {
    const next = reserved.get(table.id);
    return next && table.status === "free" && !table.service?.step
      ? {
          ...table,
          service: {
            ...table.service,
            step: "reserved" as const,
            reservedAt: next.time,
            guest: next.guestName,
          },
        }
      : table;
  });

  return (
    <LiveFloor
      restaurantId={restaurant.id}
      initialView={query.vue === "serveurs" ? "servers" : "plan"}
      initialTableId={tables.some((table) => table.id === wantedTable) ? (wantedTable ?? null) : null}
      initial={{
        generatedAt: snapshot.generatedAt,
        tables,
        cameras: snapshot.cameras,
        events: snapshot.events,
        plan,
        servers,
      }}
    />
  );
}

export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <Suspense fallback={<PageLoading standalone />}>
      <Overview searchParams={searchParams} />
    </Suspense>
  );
}
