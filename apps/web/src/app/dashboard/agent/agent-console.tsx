"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import { SettingsIcon } from "@/components/dashboard/icons";

import { isDemoCall } from "@/lib/demo";
import { spokenTime, utcToZoned } from "@/lib/reservation-rules";
import type { Call } from "@/lib/reservations";

import { type CallLink, listCallsAction, startDemoCallAction, takeOverCallAction } from "./actions";
import styles from "./agent.module.css";

const OUTCOME_LABELS: Record<Call["outcome"], string> = {
  in_progress: "Terminé",
  reservation_created: "Réservation prise",
  reservation_cancelled: "Réservation annulée",
  transferred: "Repris par l'équipe",
  information: "Renseignement",
  missed: "Sans réponse",
};

const OUTCOME_TONES: Partial<Record<Call["outcome"], string>> = {
  reservation_created: "ok",
  transferred: "warn",
};

/** Un appel jamais clos (raccroché sans que Twilio le signale) n'est plus « en cours » au bout d'un moment. */
const LIVE_FOR_MS = 30 * 60_000;
const REFRESH_MS = 3_000;

const callerLabel = (call: Call) =>
  isDemoCall(call.id)
    ? "Appel de démonstration"
    : call.channel === "simulator"
      ? "Appel de test"
      : (call.callerPhone ?? "Numéro masqué");

/** Une ligne entre parenthèses est une note de régie, pas une parole. */
const isSystemLine = (text: string) => text.startsWith("(") && text.endsWith(")");

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** Onde sonore à cinq barres ; `animated` la fait bouger (lentement au repos, vite pendant un appel). */
export function Bars({ animated, inline }: { animated?: "slow" | "fast" | undefined; inline?: boolean }) {
  return (
    <span
      className={`${styles.bars} ${inline ? styles.barsInline : ""}`}
      data-animated={animated}
      aria-hidden
    >
      <span />
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}

/**
 * La console de l'agent : son état et les chiffres du jour en tête, puis le journal des appels (la
 * liste à gauche, la transcription de l'appel choisi à droite). Le journal se relit toutes les trois
 * secondes : un appel en cours s'écrit à l'écran au fil de la conversation, et l'équipe peut le reprendre.
 */
export function AgentConsole({
  initial,
  generatedAt,
  canTransfer,
  ready,
  stepsLeft,
  initialLinks,
  initialCallId,
}: {
  initial: Call[];
  /** Heure du serveur au rendu : même affichage côté serveur et à l'hydratation. */
  generatedAt: string;
  /** Un numéro d'équipe est renseigné : la reprise d'un appel est possible. */
  canTransfer: boolean;
  /** Clé de l'agent et téléphonie configurées : l'agent décroche. */
  ready: boolean;
  stepsLeft: number;
  /** Pour chaque appel qui a abouti : la réservation prise et la fiche du client. */
  initialLinks: Record<string, CallLink>;
  /** Appel à afficher d'emblée (lien venu d'un autre onglet). */
  initialCallId: string | null;
}) {
  const [calls, setCalls] = useState(initial);
  const [now, setNow] = useState(() => new Date(generatedAt).getTime());
  const [links, setLinks] = useState(initialLinks);
  const [selectedId, setSelectedId] = useState<string | null>(initialCallId);
  const [notice, setNotice] = useState<{ callId: string; text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      const feed = await listCallsAction();
      setCalls(feed.calls);
      setLinks(feed.links);
      setNow(Date.now());
    };
    const id = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(id);
  }, []);

  const isLive = (call: Call) => !call.endedAt && now - new Date(call.startedAt).getTime() < LIVE_FOR_MS;
  // Sans choix explicite : l'appel en cours s'il y en a un, sinon le plus récent.
  const selected = calls.find((call) => call.id === selectedId) ?? calls.find(isLive) ?? calls[0] ?? null;
  const lineCount = selected?.transcript.length ?? 0;

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [selected?.id, lineCount]);

  const today = utcToZoned(new Date(now)).date;
  const todays = calls.filter((call) => utcToZoned(new Date(call.startedAt)).date === today);
  const liveCount = calls.filter(isLive).length;
  const state = liveCount > 0 ? "live" : ready ? "ready" : "setup";

  const takeOver = (call: Call) =>
    startTransition(async () => {
      const result = await takeOverCallAction(call.id);
      setNotice(
        result.ok
          ? {
              callId: call.id,
              text: result.immediate
                ? "L'appel sonne chez l'équipe."
                : "Demande enregistrée : l'agent passe la main dès que la personne a fini sa phrase.",
            }
          : { callId: call.id, text: result.error, error: true },
      );
      const feed = await listCallsAction();
      setCalls(feed.calls);
      setLinks(feed.links);
    });

  /** Lance la conversation de démonstration et l'affiche ; le volet de notifications la fait avancer. */
  const startDemo = () =>
    startTransition(async () => {
      const result = await startDemoCallAction();
      if (!result.ok) return;
      setSelectedId(result.callId);
      const feed = await listCallsAction();
      setCalls(feed.calls);
      setLinks(feed.links);
    });

  const selectedLive = selected ? isLive(selected) : false;
  const selectedLink = selected ? links[selected.id] : undefined;
  const liveMinutes = selected
    ? Math.max(0, Math.floor((now - new Date(selected.startedAt).getTime()) / 60_000))
    : 0;

  return (
    <>
      <header className={styles.hero}>
        <div className={styles.orb} data-state={state} aria-hidden>
          <span className={styles.orbRing} />
          <span className={styles.orbRing} />
          <span className={styles.orbCore}>
            <Bars animated={state === "live" ? "fast" : state === "ready" ? "slow" : undefined} />
          </span>
        </div>
        <div className={styles.heroText}>
          <h1 className={styles.title}>Agent vocal</h1>
          <div className={styles.heroState}>
            <span
              className={styles.chip}
              data-tone={state === "setup" ? "warn" : state === "live" ? "live" : "ok"}
            >
              {state === "live"
                ? plural(liveCount, "appel en cours", "appels en cours")
                : state === "ready"
                  ? "En service"
                  : "À configurer"}
            </span>
            <span className={styles.muted}>
              {!ready
                ? `Encore ${plural(stepsLeft, "étape", "étapes")} avant qu'il décroche.`
                : "Il décroche, prend les réservations et retranscrit chaque appel."}
            </span>
          </div>
        </div>
        <div className={styles.heroActions}>
          {!ready ? (
            <Link href="/dashboard/agent/reglages" className={`${styles.button} ${styles.buttonPrimary}`}>
              Terminer la mise en service
            </Link>
          ) : null}
          <button
            type="button"
            className={styles.button}
            disabled={pending || liveCount > 0}
            title="Joue une conversation écrite d'avance, comme un vrai appel, pour montrer le produit"
            onClick={startDemo}
          >
            Appel de démonstration
          </button>
          <Link href="/dashboard/agent/reglages" className={styles.button}>
            <SettingsIcon />
            Réglages
          </Link>
        </div>
      </header>

      <dl className={styles.kpis} aria-label="Aujourd'hui">
        <div className={styles.kpi}>
          <dt>Appels aujourd&apos;hui</dt>
          <dd>{todays.length}</dd>
        </div>
        <div className={styles.kpi}>
          <dt>Réservations prises</dt>
          <dd>{todays.filter((call) => call.outcome === "reservation_created").length}</dd>
        </div>
        <div className={styles.kpi}>
          <dt>Repris par l&apos;équipe</dt>
          <dd>{todays.filter((call) => call.outcome === "transferred").length}</dd>
        </div>
        <div className={styles.kpi} data-live={liveCount > 0 || undefined}>
          <dt>En cours</dt>
          <dd>{liveCount}</dd>
        </div>
      </dl>

      <section className={`${styles.panel} ${styles.panelGrow}`}>
        <header className={styles.panelHead}>
          <h2 className={styles.panelTitle}>Appels</h2>
          <span className={styles.muted}>Retranscrits par écrit, en direct</span>
        </header>

        {calls.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <Bars />
            </span>
            <p className={styles.emptyTitle}>Aucun appel pour l&apos;instant</p>
            <p className={styles.muted}>
              Dès que le numéro est branché, chaque conversation s&apos;écrit ici au fur et à mesure, et vous
              pouvez reprendre la main à tout moment.
            </p>
          </div>
        ) : (
          <div className={styles.calls}>
            <ul className={styles.callList} aria-label="Appels">
              {calls.map((call) => {
                const local = utcToZoned(new Date(call.startedAt));
                const live = isLive(call);
                return (
                  <li key={call.id}>
                    <button
                      type="button"
                      className={styles.callItem}
                      aria-current={selected?.id === call.id ? "true" : undefined}
                      onClick={() => setSelectedId(call.id)}
                    >
                      <span className={styles.callName}>{callerLabel(call)}</span>
                      <span className={styles.callTime}>{spokenTime(local.time)}</span>
                      <span>
                        <span className={styles.chip} data-tone={live ? "live" : OUTCOME_TONES[call.outcome]}>
                          {live ? "En cours" : OUTCOME_LABELS[call.outcome]}
                        </span>
                      </span>
                      <span className={styles.callDate}>
                        {local.date === today
                          ? "Aujourd'hui"
                          : `${local.date.slice(8, 10)}/${local.date.slice(5, 7)}`}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {selected ? (
              <div className={styles.callDetail}>
                <header className={styles.callHead}>
                  <div className={styles.callWho}>
                    <span className={styles.callWhoName}>{callerLabel(selected)}</span>
                    <span className={styles.callMeta}>
                      {selectedLive ? <Bars animated="fast" inline /> : null}
                      {plural(selected.transcript.length, "réplique", "répliques")} ·{" "}
                      {selectedLive
                        ? liveMinutes < 1
                          ? "en cours, à l'instant"
                          : `en cours depuis ${liveMinutes} min`
                        : OUTCOME_LABELS[selected.outcome].toLowerCase()}
                    </span>
                  </div>
                  {selected.channel === "phone" && selectedLive ? (
                    <button
                      type="button"
                      className={`${styles.button} ${styles.buttonPrimary}`}
                      disabled={
                        pending ||
                        (!canTransfer && !isDemoCall(selected.id)) ||
                        Boolean(selected.takeoverRequestedAt)
                      }
                      title={
                        canTransfer || isDemoCall(selected.id)
                          ? undefined
                          : "Renseignez d'abord le numéro de l'équipe"
                      }
                      onClick={() => takeOver(selected)}
                    >
                      {selected.takeoverRequestedAt ? "Reprise demandée" : "Reprendre l'appel"}
                    </button>
                  ) : null}
                </header>

                {notice?.callId === selected.id ? (
                  <p className={notice.error ? styles.error : styles.notice} role="status">
                    {notice.text}
                  </p>
                ) : null}
                {selectedLink ? (
                  <p className={styles.linked}>
                    <span>
                      Réservation prise pendant cet appel : <strong>{selectedLink.guestName}</strong>,{" "}
                      {selectedLink.summary}.
                    </span>
                    <Link href={selectedLink.clientHref} className={`${styles.button} ${styles.buttonSmall}`}>
                      Fiche du client
                    </Link>
                    <Link href="/dashboard/reservations" className={`${styles.button} ${styles.buttonSmall}`}>
                      Réservations
                    </Link>
                  </p>
                ) : null}
                {selected.channel === "phone" && selectedLive && !canTransfer && !isDemoCall(selected.id) ? (
                  <p className={styles.muted}>
                    Pour pouvoir reprendre un appel, renseignez le numéro de l&apos;équipe dans « Numéros ».
                  </p>
                ) : null}

                <div
                  ref={logRef}
                  className={styles.transcript}
                  aria-live="polite"
                  aria-label="Transcription de l'appel"
                >
                  {selected.transcript.map((line, index) =>
                    isSystemLine(line.text) ? (
                      <p key={index} className={styles.systemLine}>
                        {line.text.slice(1, -1)}
                      </p>
                    ) : (
                      <p key={index} className={styles.bubble} data-role={line.role}>
                        <span className={styles.bubbleRole}>
                          {line.role === "agent" ? "Agent" : "Appelant"} ·{" "}
                          {spokenTime(utcToZoned(new Date(line.at)).time)}
                        </span>
                        {line.text}
                      </p>
                    ),
                  )}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </>
  );
}
