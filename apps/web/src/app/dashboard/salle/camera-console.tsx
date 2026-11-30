"use client";

import Link from "next/link";
import { useId, useRef, useState, useSyncExternalStore } from "react";

import { ExpandIcon, LockIcon, VideoIcon } from "@/components/dashboard/icons";
import { tableHref } from "@/lib/client-key";
import type { SalleCamera, SalleSnapshot, SalleTable } from "@/lib/salle-types";

import styles from "./camera.module.css";
import { CameraScreen, isCameraOnline, tableName, type ViewMode } from "./camera-screen";
import { describeEvent, formatElapsed, formatEventTime } from "./format";
import { SalleProvider, useNow, useSalle } from "./salle-provider";
import { useSalleRealtime } from "./use-salle-realtime";

/** Valeur du choix « toutes les caméras » (les autres valeurs sont des identifiants de caméra). */
const ALL = "toutes";

const naturalOrder = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });

/**
 * L'onglet Caméra : ce que voit chaque caméra, les tables qu'elle suit et ses dernières détections.
 * L'état des tables et des caméras se met à jour tout seul (même connexion que le plan de salle).
 */
export function CameraConsole({
  restaurantId,
  initial,
  initialCameraId,
  initialTableId,
}: {
  restaurantId: string;
  initial: SalleSnapshot;
  /** Caméra affichée à l'ouverture (lien depuis le plan), sinon la première. */
  initialCameraId: string | null;
  /** Table repérée à l'ouverture (lien depuis le plan). */
  initialTableId: string | null;
}) {
  return (
    <SalleProvider initial={initial}>
      <Realtime restaurantId={restaurantId} />
      <Console
        since={new Date(initial.generatedAt).getTime()}
        initialCameraId={initialCameraId}
        initialTableId={initialTableId}
      />
    </SalleProvider>
  );
}

function Realtime({ restaurantId }: { restaurantId: string }) {
  useSalleRealtime(restaurantId);
  return null;
}

/* ------------------------------------------------------------------ plein écran */

const subscribeFullscreen = (notify: () => void) => {
  document.addEventListener("fullscreenchange", notify);
  return () => document.removeEventListener("fullscreenchange", notify);
};
const subscribeNever = () => () => undefined;

/** Le plein écran : disponible ou non sur cet appareil, actif ou non. */
function useFullscreen() {
  const active = useSyncExternalStore(
    subscribeFullscreen,
    () => document.fullscreenElement !== null,
    () => false,
  );
  const available = useSyncExternalStore(
    subscribeNever,
    () => document.fullscreenEnabled,
    () => false,
  );
  return { active, available };
}

/* ------------------------------------------------------------------ état d'une caméra */

type Tone = "live" | "warn" | "none";

function cameraState(camera: SalleCamera, now: number): { tone: Tone; label: string; short: string } {
  if (isCameraOnline(camera, now)) return { tone: "live", label: "En direct", short: "en direct" };
  if (camera.lastSeenAt) {
    return {
      tone: "warn",
      label: `Hors ligne depuis ${formatElapsed(camera.lastSeenAt, now)}`,
      short: "hors ligne",
    };
  }
  return { tone: "none", label: "Jamais connectée", short: "jamais connectée" };
}

function overallState(cameras: SalleCamera[], now: number): { tone: Tone; label: string } {
  const total = cameras.length;
  const online = cameras.filter((camera) => isCameraOnline(camera, now)).length;
  if (online === total) {
    return { tone: "live", label: total > 1 ? `${total} caméras en direct` : "Caméra en direct" };
  }
  if (online === 0) return { tone: "warn", label: total > 1 ? "Caméras hors ligne" : "Caméra hors ligne" };
  const offline = total - online;
  return { tone: "warn", label: `${offline} caméra${offline > 1 ? "s" : ""} sur ${total} hors ligne` };
}

const plural = (count: number) => (count > 1 ? "s" : "");

/* ------------------------------------------------------------------ console */

function Console({
  since,
  initialCameraId,
  initialTableId,
}: {
  since: number;
  initialCameraId: string | null;
  initialTableId: string | null;
}) {
  const tables = useSalle((state) => state.tables);
  const cameras = useSalle((state) => state.cameras);
  const events = useSalle((state) => state.events);
  const connection = useSalle((state) => state.connection);
  const now = useNow();

  const [selected, setSelected] = useState<string>(initialCameraId ?? cameras[0]?.id ?? ALL);
  const [mode, setMode] = useState<ViewMode>("image");
  /** Table repérée d'un clic (elle le reste), et table survolée (le temps du survol). */
  const [pinned, setPinned] = useState<string | null>(initialTableId);
  const [hovered, setHovered] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen();
  const tablesTitle = useId();
  const journalTitle = useId();

  if (cameras.length === 0) {
    return (
      <>
        <header className={styles.hero}>
          <div className={styles.heroText}>
            <h1 className={styles.title}>Caméra</h1>
          </div>
        </header>
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden>
            <VideoIcon />
          </span>
          <h2 className={styles.emptyTitle}>Aucune caméra installée</h2>
          <p className={styles.muted}>
            Sans caméra, l&apos;état des tables se règle à la main sur le plan de salle. Dès qu&apos;une
            caméra sera installée, ce qu&apos;elle voit s&apos;affichera ici.
          </p>
          <Link href="/dashboard" className={styles.button}>
            Ouvrir le plan de salle
          </Link>
        </div>
      </>
    );
  }

  const focused = cameras.find((camera) => camera.id === selected) ?? null;
  const shownCameras = focused ? [focused] : cameras;
  const tablesOf = (cameraId: string) =>
    tables
      .filter((table) => table.cameraId === cameraId)
      .sort((a, b) => naturalOrder.compare(tableName(a), tableName(b)));

  const followed = tables.filter((table) => cameras.some((camera) => camera.id === table.cameraId));
  const followedOccupied = followed.filter((table) => table.status === "occupied");
  const people = followedOccupied.reduce((total, table) => total + table.people, 0);
  const uncovered = tables.length - followed.length;

  const groups = shownCameras.map((camera) => ({ camera, tables: tablesOf(camera.id) }));
  const shownTables = groups.flatMap((group) => group.tables);
  const shownOccupied = shownTables.filter((table) => table.status === "occupied").length;
  const shownIds = new Set(shownTables.map((table) => table.id));
  const shownEvents = events.filter((event) => shownIds.has(event.tableId));
  const names = new Map(tables.map((table) => [table.id, tableName(table)]));

  const overall = overallState(cameras, now);
  const focusedState = focused ? cameraState(focused, now) : null;
  // Le choix « image ou schéma » n'a de sens que si une image peut arriver : caméra allumée, aperçu réglé.
  const canSwitchView = shownCameras.some(
    (camera) => camera.previewUrl && camera.layout && isCameraOnline(camera, now),
  );
  const activeId = hovered ?? pinned;

  const choose = (cameraId: string) => {
    setSelected(cameraId);
    setPinned(null);
    setHovered(null);
  };
  const pick = (tableId: string) => setPinned((current) => (current === tableId ? null : tableId));
  const toggleFullscreen = () => {
    // Le navigateur peut refuser (réglage, appareil) : dans ce cas il ne se passe rien, sans erreur.
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : stageRef.current?.requestFullscreen();
    void change?.catch(() => undefined);
  };

  return (
    <>
      <header className={styles.hero}>
        <div className={styles.heroText}>
          <h1 className={styles.title}>Caméra</h1>
          <div className={styles.heroState}>
            <span className={styles.chip} data-tone={overall.tone === "none" ? undefined : overall.tone}>
              {overall.label}
            </span>
            {connection === "reconnecting" ? (
              <span className={styles.chip} data-tone="warn" role="status">
                Connexion perdue, reconnexion…
              </span>
            ) : null}
          </div>
        </div>
        <dl className={styles.figures}>
          <div className={styles.figure}>
            <dt>
              table{plural(followed.length)} suivie{plural(followed.length)}
            </dt>
            <dd>
              {followed.length}
              <small> sur {tables.length}</small>
            </dd>
          </div>
          <div className={styles.figure}>
            <dt>occupée{plural(followedOccupied.length)}</dt>
            <dd>{followedOccupied.length}</dd>
          </div>
          <div className={styles.figure}>
            <dt>
              personne{plural(people)} comptée{plural(people)}
            </dt>
            <dd>{people}</dd>
          </div>
        </dl>
      </header>

      <div className={styles.grid}>
        <section className={styles.panel} aria-label="Vue des caméras">
          <header className={styles.panelHead}>
            {cameras.length > 1 ? (
              <div className={styles.tabs} role="group" aria-label="Choisir une caméra">
                {cameras.map((camera) => {
                  const state = cameraState(camera, now);
                  return (
                    <button
                      key={camera.id}
                      type="button"
                      className={styles.tab}
                      data-tone={state.tone}
                      aria-pressed={selected === camera.id}
                      onClick={() => choose(camera.id)}
                    >
                      <span className={styles.tabDot} aria-hidden />
                      {camera.name}
                      {state.tone === "live" ? (
                        <span className={styles.visuallyHidden}>, {state.short}</span>
                      ) : (
                        <span className={styles.tabState}>{state.short}</span>
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={styles.tab}
                  aria-pressed={focused === null}
                  onClick={() => choose(ALL)}
                >
                  Toutes
                </button>
              </div>
            ) : (
              <h2 className={styles.panelTitle}>{cameras[0]?.name}</h2>
            )}
            <div className={styles.stageTools}>
              {focusedState ? (
                <span
                  className={styles.chip}
                  data-tone={focusedState.tone === "none" ? undefined : focusedState.tone}
                >
                  {focusedState.label}
                </span>
              ) : null}
              {canSwitchView ? (
                <div className={styles.segment} role="group" aria-label="Affichage">
                  <button type="button" aria-pressed={mode === "image"} onClick={() => setMode("image")}>
                    Image
                  </button>
                  <button type="button" aria-pressed={mode === "plan"} onClick={() => setMode("plan")}>
                    Schéma
                  </button>
                </div>
              ) : null}
            </div>
          </header>

          <div ref={stageRef} className={styles.stageBody} data-view={focused ? "one" : "all"}>
            {focused ? (
              <CameraScreen
                key={focused.id}
                camera={focused}
                tables={tablesOf(focused.id)}
                now={now}
                since={since}
                mode={mode}
                activeId={activeId}
                onHover={setHovered}
                onPick={pick}
              />
            ) : (
              <ul className={styles.mosaic}>
                {cameras.map((camera) => {
                  const state = cameraState(camera, now);
                  return (
                    <li key={camera.id} className={styles.tile}>
                      <CameraScreen
                        camera={camera}
                        tables={tablesOf(camera.id)}
                        now={now}
                        since={since}
                        mode={mode}
                        compact
                      />
                      <span className={styles.tileCaption}>
                        <button
                          type="button"
                          className={styles.tileOpen}
                          aria-label={`Afficher ${camera.name} en grand`}
                          onClick={() => choose(camera.id)}
                        >
                          {camera.name}
                        </button>
                        <span
                          className={styles.chip}
                          data-tone={state.tone === "none" ? undefined : state.tone}
                        >
                          {state.label}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {fullscreen.available ? (
              <button type="button" className={styles.screenButton} onClick={toggleFullscreen}>
                <ExpandIcon />
                {fullscreen.active ? "Quitter le plein écran" : "Plein écran"}
              </button>
            ) : null}
          </div>

          <p className={styles.stageFoot}>
            <LockIcon />
            Images analysées sur place : rien n&apos;est enregistré ni envoyé.
          </p>
        </section>

        <div className={styles.side}>
          <section className={`${styles.panel} ${styles.tablesPanel}`} aria-labelledby={tablesTitle}>
            <header className={styles.panelHead}>
              <h2 id={tablesTitle} className={styles.panelTitle}>
                Tables suivies
              </h2>
              {shownTables.length > 0 ? (
                <span className={styles.meta}>
                  {shownOccupied} sur {shownTables.length} occupée{plural(shownOccupied)}
                </span>
              ) : null}
            </header>
            {shownTables.length === 0 ? (
              <p className={styles.emptyLine}>
                Aucune table n&apos;est rattachée à {focused ? "cette caméra" : "une caméra"} pour
                l&apos;instant.
              </p>
            ) : (
              <div className={styles.tableGroups}>
                {groups.map((group) => (
                  <TableGroup
                    key={group.camera.id}
                    title={groups.length > 1 ? group.camera.name : null}
                    tables={group.tables}
                    stale={!isCameraOnline(group.camera, now)}
                    now={now}
                    activeId={activeId}
                    pinnedId={pinned}
                    onHover={setHovered}
                    onPick={pick}
                  />
                ))}
              </div>
            )}
            {uncovered > 0 ? (
              <p className={styles.panelFoot}>
                {uncovered === 1
                  ? "1 autre table n'est pas filmée : son état se règle"
                  : `${uncovered} autres tables ne sont pas filmées : leur état se règle`}{" "}
                sur le plan.{" "}
                <Link href="/dashboard" className={styles.inlineLink}>
                  Ouvrir le plan
                </Link>
              </p>
            ) : null}
          </section>

          <section className={`${styles.panel} ${styles.journal}`} aria-labelledby={journalTitle}>
            <header className={styles.panelHead}>
              <h2 id={journalTitle} className={styles.panelTitle}>
                Dernières détections
              </h2>
            </header>
            {shownEvents.length === 0 ? (
              <p className={styles.emptyLine}>
                Rien pour l&apos;instant. Les arrivées et les départs s&apos;affichent ici dès que la caméra
                les détecte.
              </p>
            ) : (
              <ol className={styles.events} aria-live="polite">
                {shownEvents.map((event) => (
                  <li
                    key={event.id}
                    className={styles.event}
                    data-type={event.type}
                    data-fresh={new Date(event.createdAt).getTime() > since || undefined}
                  >
                    <span>{describeEvent(event.type, names.get(event.tableId) ?? "?", event.people)}</span>
                    <time dateTime={event.createdAt}>{formatEventTime(event.createdAt, now)}</time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ tables d'une caméra */

function TableGroup({
  title,
  tables,
  stale,
  now,
  activeId,
  pinnedId,
  onHover,
  onPick,
}: {
  /** Nom de la caméra, quand plusieurs caméras sont affichées. */
  title: string | null;
  tables: SalleTable[];
  /** Caméra hors ligne : ce qui est affiché date de son dernier signal. */
  stale: boolean;
  now: number;
  activeId: string | null;
  pinnedId: string | null;
  onHover: (tableId: string | null) => void;
  onPick: (tableId: string) => void;
}) {
  if (tables.length === 0) return null;
  return (
    <>
      {title ? <h3 className={styles.groupTitle}>{title}</h3> : null}
      <ul className={styles.tableList}>
        {tables.map((table) => {
          const occupied = table.status === "occupied";
          const name = tableName(table);
          const details = [
            table.seats ? `${table.seats} place${plural(table.seats)}` : null,
            // Caméra éteinte : on ne sait plus depuis quand, on le dit au lieu d'afficher une durée fausse.
            stale
              ? "dernier état connu"
              : occupied && table.occupiedSince
                ? `depuis ${formatElapsed(table.occupiedSince, now)}`
                : null,
          ].filter(Boolean);
          return (
            <li
              key={table.id}
              className={styles.tableRow}
              data-status={table.status}
              data-active={activeId === table.id || undefined}
              data-pinned={pinnedId === table.id || undefined}
              data-stale={stale || undefined}
            >
              <button
                type="button"
                className={styles.tableMain}
                aria-pressed={pinnedId === table.id}
                aria-label={`Table ${name}, ${occupied ? `occupée, ${table.people} personne${plural(table.people)}` : "libre"} : la repérer dans l'image`}
                onClick={() => onPick(table.id)}
                onPointerEnter={() => onHover(table.id)}
                onPointerLeave={() => onHover(null)}
                onFocus={() => onHover(table.id)}
                onBlur={() => onHover(null)}
              >
                <span className={styles.tableName}>{name}</span>
                <span className={styles.tableState}>
                  {occupied ? `Occupée · ${table.people} pers.` : "Libre"}
                </span>
                <span className={styles.tableDetail}>{details.join(" · ")}</span>
              </button>
              <Link
                href={tableHref(table.id)}
                className={styles.rowAction}
                aria-label={`Ouvrir la table ${name} sur le plan`}
              >
                Plan
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
