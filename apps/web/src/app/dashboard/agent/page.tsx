import type { Metadata } from "next";
import { Suspense } from "react";

import { getAgentRestaurant } from "@/lib/reservations";
import { getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";

import { AgentConsole } from "./agent-console";
import styles from "./agent.module.css";
import { callsFeed } from "./feed";
import { agentSetup } from "./setup";

export const metadata: Metadata = { title: "Agent vocal" };

/**
 * L'écran de tous les jours : l'état de l'agent, les chiffres du jour et le journal des appels.
 * Ce qui se règle une fois (mise en service, numéros, essai) est dans « Réglages ».
 */
async function Agent({ searchParams }: { searchParams: PageProps<"/dashboard/agent">["searchParams"] }) {
  const user = await requireUser();
  const membership = await getUserRestaurant(user.id);
  const restaurant = membership ? await getAgentRestaurant(membership.id) : null;
  if (!restaurant) return <p className={styles.muted}>Aucun restaurant rattaché à votre compte.</p>;

  const [feed, query] = await Promise.all([callsFeed(restaurant.id), searchParams]);
  // `?appel=…` ouvre le journal sur cet appel (lien depuis une réservation ou une fiche client).
  const wanted = Array.isArray(query.appel) ? query.appel[0] : query.appel;
  const setup = agentSetup(restaurant.settings.staffPhone);

  return (
    <AgentConsole
      initial={feed.calls}
      initialLinks={feed.links}
      initialCallId={feed.calls.some((call) => call.id === wanted) ? (wanted ?? null) : null}
      generatedAt={new Date().toISOString()}
      canTransfer={setup.steps.staffPhone}
      ready={setup.ready}
      stepsLeft={setup.total - setup.done}
    />
  );
}

export default function AgentPage({ searchParams }: PageProps<"/dashboard/agent">) {
  return (
    <div className={`${styles.page} ${styles.pageFill}`}>
      <Suspense
        fallback={
          <header className={styles.hero}>
            <div className={styles.heroText}>
              <h1 className={styles.title}>Agent vocal</h1>
            </div>
          </header>
        }
      >
        <Agent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
