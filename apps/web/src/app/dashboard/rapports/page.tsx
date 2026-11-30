import type { Metadata } from "next";
import Link from "next/link";
import { type CSSProperties, Suspense } from "react";

import { PageLoading } from "@/components/dashboard/page-loading";
import { getReport } from "@/lib/insights";
import { getReviewSummary } from "@/lib/reviews";
import { getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";

import styles from "../pages.module.css";

export const metadata: Metadata = { title: "Rapports" };

const WEEKDAYS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const PERIODS = [7, 30, 90] as const;

/** « AAAA-MM-JJ » → jour de la semaine abrégé et jour du mois. */
function dayLabel(date: string) {
  const weekday = WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()] ?? "";
  return { weekday, day: Number(date.slice(8, 10)) };
}

const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)} %` : "—");

/** Le bilan : réservations, travail de l'agent vocal, couverts par jour, équipe, clients, et les avis. */
async function Reports({ searchParams }: { searchParams: PageProps<"/dashboard/rapports">["searchParams"] }) {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);
  if (!restaurant) return <p className={styles.muted}>Aucun restaurant rattaché à votre compte.</p>;

  const query = await searchParams;
  const wanted = Number(Array.isArray(query.jours) ? query.jours[0] : query.jours);
  const days = PERIODS.find((period) => period === wanted) ?? 30;
  const [report, reviews] = await Promise.all([
    getReport(restaurant.id, days),
    getReviewSummary(restaurant.id),
  ]);
  const { reservations, calls, daily, byServer, topClients } = report;
  // Sans branchement Google, les avis d'exemple (jeu de données de démonstration) restent visibles.
  const showReviews = reviews.configured || reviews.latest.length > 0;
  const rated = reviews.latest.filter((review) => review.rating !== null);
  const averageRating =
    reviews.rating ??
    (rated.length > 0 ? rated.reduce((sum, review) => sum + (review.rating ?? 0), 0) / rated.length : null);
  const peak = Math.max(1, ...daily.map((entry) => entry.covers));
  const hasCovers = daily.some((entry) => entry.covers > 0);

  return (
    <div className={styles.stack}>
      <nav className={styles.segment} aria-label="Période du rapport">
        {PERIODS.map((period) => (
          <Link
            key={period}
            href={`/dashboard/rapports?jours=${period}`}
            aria-current={period === days ? "page" : undefined}
          >
            {period} jours
          </Link>
        ))}
      </nav>

      <dl className={styles.kpis}>
        <div className={styles.kpi}>
          <dt>Réservations</dt>
          <dd>{reservations.total}</dd>
        </div>
        <div className={styles.kpi}>
          <dt>Couverts réservés</dt>
          <dd>{reservations.covers}</dd>
        </div>
        <div className={styles.kpi}>
          <dt>Prises par l&apos;agent vocal</dt>
          <dd>{percent(reservations.byAgent, reservations.total)}</dd>
        </div>
        <div className={styles.kpi}>
          <dt>Clients absents</dt>
          <dd>{percent(reservations.noShows, reservations.total)}</dd>
        </div>
      </dl>

      <section className={styles.card}>
        <header className={styles.cardHead}>
          <h2 className={styles.cardTitle}>Couverts réservés par jour</h2>
          <span className={styles.muted}>
            Les {daily.length} derniers jours ·{" "}
            <Link href="/dashboard/reservations" className={styles.rowLink}>
              voir les réservations
            </Link>
          </span>
        </header>
        {hasCovers ? (
          <ol className={styles.chart}>
            {daily.map((entry) => {
              const label = dayLabel(entry.date);
              return (
                <li key={entry.date} className={styles.chartDay}>
                  <span className={styles.chartValue} aria-hidden>
                    {entry.covers > 0 ? entry.covers : ""}
                  </span>
                  <span
                    className={styles.chartBar}
                    style={{ "--share": entry.covers / peak } as CSSProperties}
                    data-empty={entry.covers === 0 || undefined}
                    aria-hidden
                  />
                  <span className={styles.chartLabel} aria-hidden>
                    {label.weekday}
                    <br />
                    {label.day}
                  </span>
                  <span className={styles.visuallyHidden}>
                    {label.weekday} {label.day} : {entry.covers} couvert{entry.covers > 1 ? "s" : ""}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className={`${styles.muted} ${styles.cardBody}`}>
            Aucune réservation sur cette période. Le graphique se remplira avec les premières réservations.
          </p>
        )}
      </section>

      <div className={styles.columns}>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h2 className={styles.cardTitle}>Équipe de salle</h2>
            <Link href="/dashboard/serveurs" className={styles.rowLink}>
              Gérer les carrés
            </Link>
          </header>
          {byServer.length === 0 ? (
            <p className={`${styles.muted} ${styles.cardBody}`}>
              Aucun serveur enregistré. Ajoutez votre équipe dans « Serveurs » pour suivre l&apos;activité de
              chaque carré.
            </p>
          ) : (
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th scope="col">Serveur</th>
                  <th scope="col" data-number>
                    Tables du carré
                  </th>
                  <th scope="col" data-number>
                    Tables installées
                  </th>
                </tr>
              </thead>
              <tbody>
                {byServer.map((server) => (
                  <tr key={server.id}>
                    <th scope="row">
                      <span className={styles.colorDot} style={{ background: server.color }} aria-hidden />
                      {server.name}
                    </th>
                    <td data-number>{server.tables}</td>
                    <td data-number>{server.seatings}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {byServer.length > 0 ? (
            <p className={`${styles.muted} ${styles.cardBody}`}>
              « Tables installées » : le nombre de fois où des clients se sont assis à une table du carré sur
              la période, d&apos;après les caméras. Le carré pris en compte est celui d&apos;aujourd&apos;hui.
            </p>
          ) : null}
        </section>

        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h2 className={styles.cardTitle}>Clients les plus fidèles</h2>
            <Link href="/dashboard/clients" className={styles.rowLink}>
              Tous les clients
            </Link>
          </header>
          {topClients.length === 0 ? (
            <p className={`${styles.muted} ${styles.cardBody}`}>Aucune réservation sur cette période.</p>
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
                </tr>
              </thead>
              <tbody>
                {topClients.map((client) => (
                  <tr key={client.key}>
                    <th scope="row">
                      <Link
                        href={`/dashboard/clients/${encodeURIComponent(client.key)}`}
                        className={styles.rowLink}
                      >
                        {client.name}
                      </Link>
                    </th>
                    <td data-number>{client.reservations}</td>
                    <td data-number>{client.covers}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <div className={styles.columns}>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h2 className={styles.cardTitle}>Agent vocal</h2>
            <Link href="/dashboard/agent" className={styles.rowLink}>
              Lire les appels
            </Link>
          </header>
          <dl className={styles.facts}>
            <dt>Appels reçus</dt>
            <dd>{calls.total}</dd>
            <dt>Réservations prises</dt>
            <dd>
              {calls.reservations} ({percent(calls.reservations, calls.total)})
            </dd>
            <dt>Repris par l&apos;équipe</dt>
            <dd>
              {calls.transferred} ({percent(calls.transferred, calls.total)})
            </dd>
            <dt>Simples renseignements</dt>
            <dd>{calls.information}</dd>
            <dt>Réservations annulées</dt>
            <dd>{reservations.cancelled}</dd>
          </dl>
        </section>

        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h2 className={styles.cardTitle}>{reviews.configured ? "Avis Google" : "Avis"}</h2>
            {showReviews && !reviews.configured ? (
              <span className={styles.tag}>Exemples de démonstration</span>
            ) : reviews.configured ? (
              <span className={styles.muted}>
                {reviews.count === null ? "Première lecture en cours" : `${reviews.count} avis`}
              </span>
            ) : (
              <span className={styles.tag}>Pas encore branché</span>
            )}
          </header>
          {!showReviews ? (
            <div className={styles.cardBody}>
              <p className={styles.muted}>
                Pour être prévenu à chaque nouvel avis, renseignez GOOGLE_PLACES_API_KEY et GOOGLE_PLACE_ID
                dans apps/web/.env.local (voir docs/avis-google/README.md). La note moyenne et les derniers
                commentaires s&apos;afficheront ici.
              </p>
            </div>
          ) : (
            <>
              <dl className={styles.facts}>
                <dt>Note moyenne</dt>
                <dd>
                  {averageRating === null ? "—" : `${averageRating.toFixed(1).replace(".", ",")} sur 5`}
                </dd>
              </dl>
              {reviews.latest.length === 0 ? (
                <p className={`${styles.muted} ${styles.cardBody}`}>
                  Aucun avis reçu de Google pour l&apos;instant.
                </p>
              ) : (
                <ul className={styles.rows}>
                  {reviews.latest.map((review) => (
                    <li key={review.id} className={styles.row}>
                      <span className={styles.rowMain}>
                        <span className={styles.rowName}>
                          {review.author ?? "Un client"} · {review.rating} sur 5
                        </span>
                        {review.body ? <span className={styles.rowNote}>{review.body}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {reviews.configured ? (
                <p className={`${styles.muted} ${styles.cardBody}`}>
                  Google ne transmet que cinq avis, ceux qu&apos;il juge les plus pertinents : un avis récent
                  peut manquer ici, mais son arrivée est signalée.
                </p>
              ) : null}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export default function ReportsPage({ searchParams }: PageProps<"/dashboard/rapports">) {
  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <h1 className={styles.pageTitle}>Rapports</h1>
        <p className={styles.muted}>D&apos;après les réservations, les appels et les caméras.</p>
      </header>
      <Suspense fallback={<PageLoading />}>
        <Reports searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
