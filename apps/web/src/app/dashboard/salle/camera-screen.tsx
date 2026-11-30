"use client";

import { useEffect, useState } from "react";

import { VideoIcon } from "@/components/dashboard/icons";
import type { CameraLayout } from "@/lib/floor-plan";
import { CAMERA_OFFLINE_AFTER_MS, type SalleCamera, type SalleTable } from "@/lib/salle-types";

import styles from "./camera.module.css";

const RETRY_MS = 5000;

/** Ce que l'équipe veut voir : l'image de la caméra, ou le schéma des zones des tables. */
export type ViewMode = "image" | "plan";

type StreamState = "loading" | "ready" | "failed";

export function isCameraOnline(camera: SalleCamera, now: number) {
  return camera.lastSeenAt !== null && now - new Date(camera.lastSeenAt).getTime() <= CAMERA_OFFLINE_AFTER_MS;
}

/** Nom affiché d'une table : celui choisi par l'équipe, à défaut son nom technique. */
export const tableName = (table: SalleTable) => table.name ?? table.label;

/* ------------------------------------------------------------------ image */

/**
 * Image de la caméra (flux MJPEG annoté par l'IA). Elle reste invisible tant qu'elle n'est pas
 * arrivée, et se reconnecte toute seule : pendant ce temps, l'écran montre le schéma des zones.
 */
function StreamImage({
  url,
  name,
  visible,
  onState,
}: {
  url: string;
  name: string;
  visible: boolean;
  onState: (state: StreamState) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!failed) return;
    const id = setTimeout(() => {
      setFailed(false);
      setAttempt((value) => value + 1);
    }, RETRY_MS);
    return () => clearTimeout(id);
  }, [failed]);

  // L'image disparaît (autre affichage, autre caméra) : l'écran repart de zéro.
  useEffect(() => () => onState("loading"), [onState]);

  if (failed) return null;

  const fail = () => {
    setFailed(true);
    onState("failed");
  };
  const src = attempt === 0 ? url : `${url}${url.includes("?") ? "&" : "?"}r=${attempt}`;

  return (
    // Flux MJPEG : next/image ne sait pas l'afficher.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={src}
      src={src}
      alt={visible ? `${name} : image analysée en direct` : ""}
      className={styles.stream}
      data-visible={visible || undefined}
      // L'image est déjà dans la page avant que React ne s'y branche : si elle est arrivée (ou a
      // échoué) entre-temps, onLoad et onError ne se déclenchent jamais. On le constate ici.
      ref={(image) => {
        if (!image) return;
        if (image.naturalWidth > 0) onState("ready");
        else if (image.complete) fail();
      }}
      onLoad={() => onState("ready")}
      onError={fail}
    />
  );
}

/* ------------------------------------------------------------------ zones des tables */

/**
 * Les zones des tables, telles que la caméra les voit. Seules : c'est le schéma (chaque zone porte
 * son état). Par-dessus l'image (`overlay`) : rien, sauf le contour de la table repérée.
 */
function Zones({
  layout,
  tables,
  overlay,
  compact,
  activeId,
  since,
  onHover,
  onPick,
}: {
  layout: CameraLayout;
  tables: SalleTable[];
  overlay: boolean;
  compact: boolean;
  activeId: string | null;
  since: number;
  onHover?: ((tableId: string | null) => void) | undefined;
  onPick?: ((tableId: string) => void) | undefined;
}) {
  const [width, height] = layout.resolution;
  const byLabel = new Map(tables.map((table) => [table.label, table]));
  const nameSize = width * (compact ? 0.042 : 0.03);
  const detailSize = width * 0.022;

  return (
    // Le schéma répète ce que dit la liste des tables : il est masqué aux lecteurs d'écran.
    <svg
      className={styles.zones}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      data-compact={compact || undefined}
      aria-hidden
    >
      {layout.tables.map((zone) => {
        const table = byLabel.get(zone.label);
        if (!table || zone.polygon.length < 3) return null;

        const xs = zone.polygon.map(([x]) => x);
        const ys = zone.polygon.map(([, y]) => y);
        const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
        const centerY = (Math.min(...ys) + Math.max(...ys)) / 2;
        const occupied = table.status === "occupied";
        const active = table.id === activeId;
        const fresh = table.updatedAt !== null && new Date(table.updatedAt).getTime() > since;
        const detail = occupied ? `${table.people} pers.` : "Libre";
        const labelled = !overlay || active;

        return (
          <g
            // Un nouvel état remonte la zone : son animation rejoue.
            key={`${table.id}:${table.updatedAt ?? ""}`}
            className={styles.zone}
            data-status={table.status}
            data-active={active || undefined}
            data-overlay={overlay || undefined}
            data-fresh={fresh || undefined}
            onPointerEnter={() => onHover?.(table.id)}
            onPointerLeave={() => onHover?.(null)}
            onClick={() => onPick?.(table.id)}
          >
            <polygon points={zone.polygon.map(([x, y]) => `${x},${y}`).join(" ")} />
            {labelled && compact ? (
              <text className={styles.zoneName} x={centerX} y={centerY + nameSize * 0.35} fontSize={nameSize}>
                {tableName(table)}
                {occupied ? ` · ${table.people}` : ""}
              </text>
            ) : null}
            {labelled && !compact ? (
              <>
                <text
                  className={styles.zoneName}
                  x={centerX}
                  y={centerY - detailSize * 0.2}
                  fontSize={nameSize}
                >
                  {tableName(table)}
                </text>
                <text
                  className={styles.zoneDetail}
                  x={centerX}
                  y={centerY + detailSize * 1.15}
                  fontSize={detailSize}
                >
                  {detail}
                </text>
              </>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

/* ------------------------------------------------------------------ écran d'une caméra */

/**
 * L'écran d'une caméra. Il montre toujours quelque chose d'utile : l'image quand elle arrive, sinon
 * le schéma des zones avec l'état de chaque table, et dit clairement pourquoi quand l'image manque.
 */
export function CameraScreen({
  camera,
  tables,
  now,
  since,
  mode,
  compact = false,
  activeId = null,
  onHover,
  onPick,
}: {
  camera: SalleCamera;
  tables: SalleTable[];
  now: number;
  /** Début de l'affichage (ms) : ce qui a changé depuis se signale un instant. */
  since: number;
  mode: ViewMode;
  compact?: boolean;
  activeId?: string | null;
  onHover?: (tableId: string | null) => void;
  onPick?: (tableId: string) => void;
}) {
  const [stream, setStream] = useState<StreamState>("loading");

  const online = isCameraOnline(camera, now);
  const neverSeen = camera.lastSeenAt === null;
  const wantsImage = mode === "image" && camera.previewUrl !== null;
  const showImage = wantsImage && stream === "ready";
  const layout = camera.layout && camera.layout.tables.length > 0 ? camera.layout : null;
  const blank = !layout && !showImage;

  let note: string | null = null;
  if (blank || compact) note = null;
  else if (neverSeen) note = "Cette caméra ne s'est encore jamais connectée.";
  else if (!online) note = "Caméra hors ligne : les tables affichent leur dernier état connu.";
  else if (wantsImage && stream === "failed")
    note = "Image indisponible sur cet appareil : voici le schéma des zones. Nouvel essai automatique.";

  return (
    <span className={styles.screen}>
      {wantsImage && camera.previewUrl ? (
        <StreamImage url={camera.previewUrl} name={camera.name} visible={showImage} onState={setStream} />
      ) : null}

      {layout ? (
        <Zones
          layout={layout}
          tables={tables}
          overlay={showImage}
          compact={compact}
          activeId={activeId}
          since={since}
          onHover={onHover}
          onPick={onPick}
        />
      ) : null}

      {blank ? (
        <span className={styles.screenEmpty}>
          <span className={styles.emptyIcon} aria-hidden>
            <VideoIcon />
          </span>
          <span className={styles.emptyTitle}>
            {wantsImage && stream === "loading" ? "Connexion à la caméra…" : "Aucune image pour l'instant"}
          </span>
          {compact ? null : (
            <span className={styles.muted}>
              {neverSeen
                ? "Cette caméra ne s'est encore jamais connectée. Le boîtier d'analyse du restaurant doit être allumé et relié au réseau."
                : online
                  ? "La caméra n'a pas encore transmis l'emplacement des tables."
                  : "La caméra est hors ligne. Vérifiez que le boîtier d'analyse du restaurant est allumé et relié au réseau."}
            </span>
          )}
        </span>
      ) : null}

      {compact || blank ? null : (
        <span className={styles.screenBadge} data-tone={showImage && online ? "live" : undefined}>
          {showImage ? (online ? "Image en direct" : "Image") : "Schéma des zones"}
        </span>
      )}

      {note ? (
        <span className={styles.screenNote} role="status">
          {note}
        </span>
      ) : null}
    </span>
  );
}
