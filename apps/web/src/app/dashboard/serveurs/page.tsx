import type { Metadata } from "next";
import { Suspense } from "react";

import { PageLoading } from "@/components/dashboard/page-loading";
import { getFloorPlan } from "@/lib/floor-plan-store";
import { getSalleSnapshot, getUserRestaurant } from "@/lib/salle";
import { listServers } from "@/lib/servers";
import { requireUser } from "@/lib/session";

import styles from "../pages.module.css";
import { ServersBoard } from "./servers-board";

export const metadata: Metadata = { title: "Serveurs" };

/** L'équipe de salle et le carré de tables de chacun. */
async function Servers() {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);
  if (!restaurant) return <p className={styles.muted}>Aucun restaurant rattaché à votre compte.</p>;

  const [servers, snapshot, plan] = await Promise.all([
    listServers(restaurant.id),
    getSalleSnapshot(restaurant.id),
    getFloorPlan(restaurant.id),
  ]);

  return (
    <ServersBoard
      initialServers={servers}
      tables={snapshot.tables.map((table) => ({
        id: table.id,
        name: table.name ?? table.label,
        seats: table.seats,
        serverId: table.serverId,
        occupied: table.status === "occupied",
      }))}
      plan={plan}
    />
  );
}

export default function ServersPage() {
  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <h1 className={styles.pageTitle}>Serveurs</h1>
        <p className={styles.muted}>Votre équipe de salle, et le carré de tables de chacun.</p>
      </header>
      <Suspense fallback={<PageLoading />}>
        <Servers />
      </Suspense>
    </div>
  );
}
