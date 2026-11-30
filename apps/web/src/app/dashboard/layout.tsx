import { Suspense } from "react";

import { LiveNotices } from "@/components/dashboard/live-notices";
import { AccountCard, Sidebar, Topbar, type TopbarData } from "@/components/dashboard/shell";
import styles from "@/components/dashboard/shell.module.css";
import { getSalleSnapshot, getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";
import { isAgentConfigured } from "@/lib/voice-agent/agent";
import { isTelephonyConfigured } from "@/lib/voice-agent/twilio";

/** Carte du compte (restaurant, e-mail) : rendue en streaming, comme la barre du haut. */
async function AccountWithData() {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);
  return <AccountCard restaurant={restaurant?.name ?? null} email={user.email} />;
}

/** Barre du haut avec ses données (caméras du restaurant) : rendue en streaming. */
async function TopbarWithData() {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);
  const snapshot = restaurant ? await getSalleSnapshot(restaurant.id) : null;

  const data: TopbarData = {
    restaurantId: restaurant?.id ?? null,
    generatedAt: snapshot?.generatedAt ?? new Date().toISOString(),
    cameras: snapshot?.cameras.map((camera) => ({ id: camera.id, lastSeenAt: camera.lastSeenAt })) ?? [],
    agent: isAgentConfigured() && isTelephonyConfigured() ? "active" : "setup",
  };

  return <Topbar data={data} />;
}

/**
 * Cadre de l'application (thème sombre uniquement) : barre latérale à gauche, barre du haut, puis
 * le contenu de la page. Les notifications flottent par-dessus, sur tous les onglets.
 */
export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className={styles.shell}>
      <div className={styles.frame}>
        <Sidebar
          account={
            <Suspense fallback={<AccountCard restaurant={null} email={null} />}>
              <AccountWithData />
            </Suspense>
          }
        />
        <div className={styles.main}>
          <Suspense fallback={<Topbar data={null} />}>
            <TopbarWithData />
          </Suspense>
          <div className={styles.content}>{children}</div>
        </div>
      </div>
      {/* L'adresse courante n'est connue qu'à l'affichage : le volet arrive en différé. */}
      <Suspense fallback={null}>
        <LiveNotices />
      </Suspense>
    </div>
  );
}
