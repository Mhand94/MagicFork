import type { Metadata } from "next";
import { Suspense } from "react";

import { PageLoading } from "@/components/dashboard/page-loading";
import { getSalleSnapshot, getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";

import styles from "./camera.module.css";
import { CameraConsole } from "./camera-console";

export const metadata: Metadata = { title: "Caméra" };

function Head() {
  return (
    <header className={styles.hero}>
      <div className={styles.heroText}>
        <h1 className={styles.title}>Caméra</h1>
      </div>
    </header>
  );
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Ce que voient les caméras : chargement initial côté serveur, puis mises à jour en temps réel.
 * `?table=…` ouvre la caméra qui filme cette table et la repère dans l'image (lien depuis le plan) ;
 * `?camera=…` ouvre une caméra précise.
 */
async function Cameras({ searchParams }: { searchParams: PageProps<"/dashboard/salle">["searchParams"] }) {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);
  if (!restaurant) {
    return (
      <>
        <Head />
        <p className={styles.muted}>Aucun restaurant rattaché à votre compte.</p>
      </>
    );
  }

  const [snapshot, query] = await Promise.all([getSalleSnapshot(restaurant.id), searchParams]);
  const wantedTable = snapshot.tables.find((table) => table.id === first(query.table)) ?? null;
  const wantedCameraId = first(query.camera) ?? wantedTable?.cameraId ?? null;
  const wantedCamera = snapshot.cameras.find((camera) => camera.id === wantedCameraId) ?? null;

  return (
    <CameraConsole
      restaurantId={restaurant.id}
      initial={snapshot}
      initialCameraId={wantedCamera?.id ?? null}
      initialTableId={wantedCamera && wantedTable?.cameraId === wantedCamera.id ? wantedTable.id : null}
    />
  );
}

export default function CameraPage({ searchParams }: PageProps<"/dashboard/salle">) {
  return (
    <div className={styles.page}>
      <Suspense
        fallback={
          <>
            <Head />
            <PageLoading />
          </>
        }
      >
        <Cameras searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
