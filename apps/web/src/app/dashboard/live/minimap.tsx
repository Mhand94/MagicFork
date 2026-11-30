"use client";

import { memo, type PointerEvent } from "react";

import type { Bounds, TablePlacement } from "@/lib/floor-plan";
import type { SalleTable } from "@/lib/salle-types";

import styles from "./live-floor.module.css";
import { displayStatus } from "./statuses";
import type { MapView } from "./use-map-view";

const percent = (value: number) => `${value * 100}%`;

/** Les tables en petits points de couleur : redessinées seulement quand le plan ou un statut change. */
const Dots = memo(function Dots({
  bounds,
  placements,
  tables,
}: {
  bounds: Bounds;
  placements: TablePlacement[];
  tables: Map<string, SalleTable>;
}) {
  return placements.map((placement) => {
    const table = tables.get(placement.id);
    if (!table) return null;
    return (
      <span
        key={placement.id}
        className={styles.miniDot}
        data-status={displayStatus(table)}
        style={{
          left: percent((placement.x - bounds.x) / bounds.width),
          top: percent((placement.y - bounds.y) / bounds.height),
          width: percent(placement.width / bounds.width),
          height: percent(placement.height / bounds.height),
        }}
      />
    );
  });
});

/**
 * Mini-carte : toute la salle en réduction, avec le cadre de ce qu'on regarde. Elle n'apparaît que
 * lorsque la salle déborde de la vue ; un clic ou un glisser y déplace la vue.
 */
export function Minimap({
  bounds,
  view,
  size,
  placements,
  tables,
  onJump,
}: {
  /** Rectangle englobant le plan (unités de plan). */
  bounds: Bounds;
  view: MapView;
  /** Taille de la vue, en pixels d'écran. */
  size: { width: number; height: number };
  placements: TablePlacement[];
  tables: Map<string, SalleTable>;
  onJump: (worldX: number, worldY: number) => void;
}) {
  // Ce que la vue montre, en fractions de la salle.
  const left = (-view.x / view.k - bounds.x) / bounds.width;
  const top = (-view.y / view.k - bounds.y) / bounds.height;
  const width = size.width / view.k / bounds.width;
  const height = size.height / view.k / bounds.height;

  const jump = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    onJump(
      bounds.x + ((event.clientX - rect.left) / rect.width) * bounds.width,
      bounds.y + ((event.clientY - rect.top) / rect.height) * bounds.height,
    );
  };

  return (
    <div
      className={styles.minimap}
      // La mini-carte garde les proportions de la salle, dans une boîte de taille limitée.
      style={{ aspectRatio: `${bounds.width} / ${bounds.height}` }}
      data-tall={bounds.height > bounds.width * 0.75 || undefined}
      role="img"
      aria-label="Mini-carte de la salle : cliquez pour vous y déplacer"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        jump(event);
      }}
      onPointerMove={(event) => {
        if (event.buttons === 1) jump(event);
      }}
    >
      <Dots bounds={bounds} placements={placements} tables={tables} />
      <span
        className={styles.miniFrame}
        style={{
          left: percent(Math.max(0, left)),
          top: percent(Math.max(0, top)),
          width: percent(Math.min(1, left + width) - Math.max(0, left)),
          height: percent(Math.min(1, top + height) - Math.max(0, top)),
        }}
      />
    </div>
  );
}
