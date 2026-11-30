import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageLoading } from "@/components/dashboard/page-loading";
import { callHref, newReservationHref, tableHref } from "@/lib/client-key";
import { spokenDate, spokenTime, utcToZoned } from "@/lib/reservation-rules";
import { listClientReservations } from "@/lib/reservations";
import { getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";

import styles from "../../pages.module.css";

export const metadata: Metadata = { title: "Fiche client" };

const STATUS_LABELS = {
  confirmed: "Confirmée",
  seated: "Arrivée",
  completed: "Terminée",
  cancelled: "Annulée",
  no_show: "Absent",
} as const;

/** À partir de ce nombre de réservations, le client est signalé comme habitué. */
const REGULAR_FROM = 3;

function decodeKey(raw: string) {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** La fiche d'un client : ses chiffres, puis tout son historique de réservations. */
async function ClientCard({ params }: { params: PageProps<"/dashboard/clients/[key]">["params"] }) {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);
  if (!restaurant) return <p className={styles.muted}>Aucun restaurant rattaché à votre compte.</p>;

  const { key } = await params;
  const history = await listClientReservations(restaurant.id, decodeKey(key));
  const latest = history[0];
  if (!latest) {
    return (
      <div className={styles.empty}>
        <h1 className={styles.emptyTitle}>Client introuvable</h1>
        <p className={styles.muted}>Cette fiche n&apos;existe pas, ou ses réservations ont été supprimées.</p>
        <Link href="/dashboard/clients" className={styles.button}>
          Revenir aux clients
        </Link>
      </div>
    );
  }

  const now = new Date().getTime();
  const kept = history.filter((entry) => entry.status !== "cancelled");
  const honoured = kept.filter((entry) => entry.status !== "no_show");
  const noShows = history.filter((entry) => entry.status === "no_show").length;
  const lastVisit = honoured.find((entry) => new Date(entry.startsAt).getTime() <= now);
  const phone = history.find((entry) => entry.phone)?.phone ?? null;

  return (
    <>
      <header className={styles.pageHead}>
        <div className={styles.headText}>
          <h1 className={styles.pageTitle}>{latest.guestName}</h1>
          <p className={styles.clientMeta}>
            <span className={styles.muted}>{phone ?? "Sans numéro"}</span>
            {kept.length >= REGULAR_FROM ? <span className={styles.tag}>Habitué</span> : null}
            {noShows > 0 ? (
              <span className={styles.tag} data-status="no_show">
                {noShows} absence{noShows > 1 ? "s" : ""}
              </span>
            ) : null}
          </p>
        </div>
        <Link
          href={newReservationHref(latest.guestName, phone)}
          className={`${styles.button} ${styles.buttonPrimary} ${styles.headAction}`}
        >
          Nouvelle réservation
        </Link>
      </header>

      <div className={styles.stack}>
        <dl className={styles.kpis}>
          <div className={styles.kpi}>
            <dt>Réservations</dt>
            <dd>{kept.length}</dd>
          </div>
          <div className={styles.kpi}>
            <dt>Couverts</dt>
            <dd>{honoured.reduce((sum, entry) => sum + entry.partySize, 0)}</dd>
          </div>
          <div className={styles.kpi}>
            <dt>Absences</dt>
            <dd>{noShows}</dd>
          </div>
          <div className={styles.kpi}>
            <dt>Dernière venue</dt>
            <dd className={styles.kpiText}>
              {lastVisit ? spokenDate(utcToZoned(new Date(lastVisit.startsAt)).date) : "Pas encore venu"}
            </dd>
          </div>
        </dl>

        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h2 className={styles.cardTitle}>Historique</h2>
            <span className={styles.muted}>De la plus récente à la plus ancienne</span>
          </header>
          <ul className={styles.rows}>
            {history.map((entry) => {
              const local = utcToZoned(new Date(entry.startsAt));
              return (
                <li
                  key={entry.id}
                  className={styles.row}
                  data-muted={entry.status === "cancelled" || entry.status === "no_show" || undefined}
                >
                  <span className={styles.rowTime}>{spokenTime(local.time)}</span>
                  <span className={styles.rowMain}>
                    <span className={styles.rowName}>{spokenDate(local.date)}</span>
                    <span className={styles.muted}>
                      {entry.partySize} pers.
                      {entry.tableId && entry.tableLabel ? (
                        <>
                          {" · "}
                          <Link href={tableHref(entry.tableId)} className={styles.rowLink}>
                            table {entry.tableLabel}
                          </Link>
                        </>
                      ) : (
                        " · sans table"
                      )}
                    </span>
                    {entry.notes ? <span className={styles.rowNote}>{entry.notes}</span> : null}
                  </span>
                  {entry.callId ? (
                    <Link href={callHref(entry.callId)} className={styles.tag} data-source="phone_agent">
                      Agent vocal · lire l&apos;appel
                    </Link>
                  ) : (
                    <span className={styles.tag} data-source={entry.source}>
                      {entry.source === "phone_agent" ? "Agent vocal" : "Équipe"}
                    </span>
                  )}
                  <span className={styles.tag} data-status={entry.status}>
                    {STATUS_LABELS[entry.status]}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </>
  );
}

export default function ClientPage({ params }: PageProps<"/dashboard/clients/[key]">) {
  return (
    <div className={styles.page}>
      <Link href="/dashboard/clients" className={styles.back}>
        <span aria-hidden>←</span> Clients
      </Link>
      <Suspense fallback={<PageLoading />}>
        <ClientCard params={params} />
      </Suspense>
    </div>
  );
}
