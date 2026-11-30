"use client";

import { type CSSProperties, type KeyboardEvent, memo, type PointerEvent, useRef } from "react";

import { CakeIcon, CrownIcon } from "@/components/dashboard/icons";
import { chairsFor, type PlanItem, type TablePlacement } from "@/lib/floor-plan";
import type { SalleTable } from "@/lib/salle-types";
import type { Server } from "@/lib/server-types";

import styles from "./live-floor.module.css";
import { displayStatus, elapsedMinutes, formatElapsed, statusLabel, tableName } from "./statuses";

export type ViewMode = "plan" | "servers";
export type Selection = { kind: "table" | "item"; id: string };

/** Zone des tables qui ne sont suivies par aucune caméra. */
export const NO_CAMERA = "sans-camera";

/** Longueur en unités de plan. */
const s = (value: number) => `calc(var(--s) * ${value})`;

/* ------------------------------------------------------------------ déplacement et redimensionnement */

/** Pas de la grille d'aimantation dans l'éditeur (unités de plan). */
const SNAP = 5;
const snap = (value: number) => Math.round(value / SNAP) * SNAP;

type Box = { x: number; y: number; width: number; height: number };

/** Ce que l'éditeur attend d'un élément : le déplacer, le redimensionner. */
type EditHandlers = {
  onMove: (x: number, y: number) => void;
  onResize: (width: number, height: number) => void;
};

/**
 * Rend un élément du plan modifiable dans l'éditeur : déplacement à la souris ou au doigt (aimanté
 * sur une grille) et au clavier avec les flèches, redimensionnement par la poignée d'angle.
 * Un appui sans déplacement ouvre l'élément (`onOpen`). `getScale` donne le zoom de la carte au
 * moment du geste.
 */
function useItemEdit(
  box: Box,
  getScale: () => number,
  edit: EditHandlers | null,
  onOpen: () => void,
  minSize: number,
) {
  const origin = useRef<{
    startX: number;
    startY: number;
    box: Box;
    scale: number;
    moved: boolean;
    resize: boolean;
  } | null>(null);
  if (!edit) return null;

  const start = (event: PointerEvent<HTMLElement>, resize: boolean) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // La carte ne doit pas se déplacer pendant qu'on manipule un élément.
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    origin.current = {
      startX: event.clientX,
      startY: event.clientY,
      box,
      scale: getScale(),
      moved: false,
      resize,
    };
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const from = origin.current;
    if (!from) return;
    event.stopPropagation();
    const dx = (event.clientX - from.startX) / from.scale;
    const dy = (event.clientY - from.startY) / from.scale;
    if (!from.moved && Math.hypot(event.clientX - from.startX, event.clientY - from.startY) < 4) return;
    from.moved = true;
    if (from.resize) {
      edit.onResize(
        Math.max(minSize, snap(from.box.width + dx)),
        Math.max(minSize, snap(from.box.height + dy)),
      );
    } else {
      edit.onMove(snap(from.box.x + dx), snap(from.box.y + dy));
    }
  };
  const end = (event: PointerEvent<HTMLElement>) => {
    const from = origin.current;
    origin.current = null;
    event.stopPropagation();
    if (from && !from.moved && !from.resize && event.type === "pointerup") onOpen();
  };

  return {
    body: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => start(event, false),
      onPointerMove: move,
      onPointerUp: end,
      onPointerCancel: end,
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
          return;
        }
        const step = event.shiftKey ? SNAP : SNAP * 4;
        const moves: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, -step],
          ArrowDown: [0, step],
        };
        const delta = moves[event.key];
        if (!delta) return;
        event.preventDefault();
        edit.onMove(box.x + delta[0], box.y + delta[1]);
      },
    },
    handle: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => start(event, true),
      onPointerMove: move,
      onPointerUp: end,
      onPointerCancel: end,
    },
  };
}

/* ------------------------------------------------------------------ chaises */

/**
 * Une chaise est un ergot arrondi collé au plateau : il dépasse de `CHAIR_OUT` et se glisse en
 * partie dessous, comme sur les plans d'hôte.
 */
const CHAIR_WIDTH = 22;
const CHAIR_DEPTH = 16;
const CHAIR_OUT = 8;

/** Positions de `count` éléments de taille `size` répartis et centrés sur un côté de longueur `side`. */
function spread(count: number, side: number, size: number, minGap: number, maxGap: number, margin: number) {
  if (count === 0) return [];
  const free = side - margin * 2 - count * size;
  const gap = count > 1 ? Math.min(maxGap, Math.max(minGap, free / (count - 1))) : 0;
  const start = (side - (count * size + (count - 1) * gap)) / 2;
  return Array.from({ length: count }, (_, index) => start + index * (size + gap));
}

function Chairs({ placement, seats }: { placement: TablePlacement; seats: number | null }) {
  if (placement.shape === "round") {
    const count = Math.max(1, Math.min(seats ?? 4, 16));
    // Le centre de l'ergot est sur le bord du plateau, décalé vers l'extérieur.
    const radius = placement.width / 2 + CHAIR_OUT - CHAIR_DEPTH / 2;
    return Array.from({ length: count }, (_, index) => {
      // Deux chaises : en haut et en bas ; quatre : aux quatre côtés ; au-delà : réparties autour.
      const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
      return (
        <span
          key={index}
          className={styles.chair}
          style={{
            left: s(placement.width / 2 + Math.cos(angle) * radius - CHAIR_WIDTH / 2),
            top: s(placement.height / 2 + Math.sin(angle) * radius - CHAIR_DEPTH / 2),
            width: s(CHAIR_WIDTH),
            height: s(CHAIR_DEPTH),
            transform: `rotate(${(angle * 180) / Math.PI + 90}deg)`,
          }}
        />
      );
    });
  }

  const [top, right, bottom, left] = chairsFor(seats);
  const horizontal = (count: number, edge: "top" | "bottom") =>
    spread(count, placement.width, CHAIR_WIDTH, 8, 22, 10).map((offset) => (
      <span
        key={`${edge}-${offset}`}
        className={styles.chair}
        style={{ left: s(offset), [edge]: s(-CHAIR_OUT), width: s(CHAIR_WIDTH), height: s(CHAIR_DEPTH) }}
      />
    ));
  const vertical = (count: number, edge: "left" | "right") =>
    spread(count, placement.height, CHAIR_WIDTH, 8, 22, 10).map((offset) => (
      <span
        key={`${edge}-${offset}`}
        className={styles.chair}
        style={{ top: s(offset), [edge]: s(-CHAIR_OUT), width: s(CHAIR_DEPTH), height: s(CHAIR_WIDTH) }}
      />
    ));
  return (
    <>
      {horizontal(top, "top")}
      {horizontal(bottom, "bottom")}
      {vertical(left, "left")}
      {vertical(right, "right")}
    </>
  );
}

/* ------------------------------------------------------------------ table */

type Caption = { text: string; strong?: boolean; cake?: boolean };

/**
 * Ce qui est écrit sous la table, selon l'onglet choisi : le pion ne porte que le numéro, les
 * informations du service se lisent en dessous.
 */
function tableCaption(table: SalleTable, view: ViewMode, now: number, server: Server | null): Caption | null {
  const status = displayStatus(table);
  const service = table.service;

  // Onglet « Serveurs » : sous chaque table, le nom de celui qui en a la charge.
  if (view === "servers") return server ? { text: server.name } : null;

  if (status === "free") return null;
  if (status === "reserved") {
    return {
      text: service?.reservedAt ? `Réservée · ${service.reservedAt.replace(":", " h ")}` : "Réservée",
    };
  }
  const minutes = elapsedMinutes(table.occupiedSince, now);
  const elapsed = minutes === null ? null : formatElapsed(minutes);
  if (status === "urgent") return { text: ["À servir", elapsed].filter(Boolean).join(" · "), strong: true };
  if (/anniv/i.test(service?.note ?? "")) return { text: "Anniversaire", cake: true };

  const count = table.status === "occupied" ? table.people : null;
  const parts = [count ? `${count} pers.` : null, elapsed].filter(Boolean);
  return parts.length > 0 ? { text: parts.join(" · ") } : null;
}

/** Gestes de l'éditeur et ouverture, désignés par identifiant : ces fonctions ne changent jamais. */
type LayerHandlers = {
  getScale: () => number;
  onOpenTable: (tableId: string) => void;
  onMoveTable: (tableId: string, x: number, y: number) => void;
  onResizeTable: (tableId: string, width: number, height: number) => void;
  onOpenItem: (itemId: string) => void;
  onMoveItem: (itemId: string, x: number, y: number) => void;
  onResizeItem: (itemId: string, width: number, height: number) => void;
};

// Mémoïsé : avec des centaines de tables, seule celle qui change est redessinée.
const PlanTable = memo(function PlanTable({
  placement,
  table,
  server,
  view,
  now,
  dimmed,
  selected,
  editable,
  handlers,
}: {
  placement: TablePlacement;
  table: SalleTable;
  /** Serveur à qui la table est attribuée. */
  server: Server | null;
  view: ViewMode;
  now: number;
  dimmed: boolean;
  selected: boolean;
  editable: boolean;
  handlers: LayerHandlers;
}) {
  const id = placement.id;
  const open = () => handlers.onOpenTable(id);
  const editing = useItemEdit(
    placement,
    handlers.getScale,
    editable
      ? {
          onMove: (x, y) => handlers.onMoveTable(id, x, y),
          onResize: (width, height) => handlers.onResizeTable(id, width, height),
        }
      : null,
    open,
    44,
  );
  const status = displayStatus(table);
  const name = tableName(table);
  const caption = tableCaption(table, view, now, server);
  // Le liseré porte la couleur de repère de la table, ou celle du serveur dans l'onglet « Serveurs ».
  const mark = view === "servers" ? (server?.color ?? null) : placement.color;

  return (
    <button
      type="button"
      className={styles.table}
      data-status={status}
      data-shape={placement.shape}
      data-dimmed={dimmed || undefined}
      data-selected={selected || undefined}
      data-editable={editing ? true : undefined}
      aria-label={`Table ${name}, ${statusLabel(status)}${caption ? `, ${caption.text}` : ""}. ${editing ? "Flèches pour déplacer, Entrée pour ouvrir." : "Ouvrir le détail."}`}
      style={
        {
          left: s(placement.x),
          top: s(placement.y),
          width: s(placement.width),
          height: s(placement.height),
          "--mark": mark ?? undefined,
        } as CSSProperties
      }
      // Hors éditeur, c'est le clic qui ouvre le détail (un glisser déplace la vue).
      onClick={editing ? undefined : open}
      {...editing?.body}
    >
      <Chairs placement={placement} seats={table.seats} />
      <span className={styles.tableBody} data-marked={mark ? true : undefined}>
        <span className={styles.tableLabel}>{name}</span>
      </span>
      {caption ? (
        <span
          className={`${styles.caption} ${caption.strong ? styles.captionStrong : ""}`}
          data-cake={caption.cake || undefined}
        >
          {caption.cake ? <CakeIcon /> : null}
          {caption.text}
        </span>
      ) : null}
      {status === "urgent" ? (
        <span className={styles.alert} aria-hidden>
          !
        </span>
      ) : null}
      {status === "reserved" ? <CrownIcon className={styles.crown} /> : null}
      {editing && selected ? <span className={styles.resizeHandle} aria-hidden {...editing.handle} /> : null}
    </button>
  );
});

/* ------------------------------------------------------------------ décor */

const PlanDecor = memo(function PlanDecor({
  item,
  selected,
  editable,
  handlers,
}: {
  item: PlanItem;
  selected: boolean;
  editable: boolean;
  handlers: LayerHandlers;
}) {
  const id = item.id;
  const editing = useItemEdit(
    item,
    handlers.getScale,
    editable
      ? {
          onMove: (x, y) => handlers.onMoveItem(id, x, y),
          onResize: (width, height) => handlers.onResizeItem(id, width, height),
        }
      : null,
    () => handlers.onOpenItem(id),
    item.kind === "wall" || item.kind === "door" ? 10 : 30,
  );
  const showLabel = item.kind === "bar" || item.kind === "label";

  return (
    <span
      className={styles.item}
      data-kind={item.kind}
      data-floor={item.floor ?? undefined}
      data-selected={selected || undefined}
      data-editable={editing ? true : undefined}
      tabIndex={editing ? 0 : undefined}
      role={editing ? "button" : undefined}
      aria-label={editing ? `Élément du plan. Flèches pour déplacer, Entrée pour ouvrir.` : undefined}
      style={{ left: s(item.x), top: s(item.y), width: s(item.width), height: s(item.height) }}
      {...editing?.body}
    >
      {showLabel && item.label ? <span className={styles.itemLabel}>{item.label}</span> : null}
      {editing && selected ? <span className={styles.resizeHandle} aria-hidden {...editing.handle} /> : null}
    </span>
  );
});

/* ------------------------------------------------------------------ contenu du plan */

/**
 * Tout ce qui est posé sur le plan. Mémoïsé à part : se promener ou zoomer ne change que la
 * transformation du conteneur, sans redessiner les tables — indispensable pour une grande salle.
 */
export const PlanLayer = memo(function PlanLayer({
  items,
  placements,
  tables,
  servers,
  view,
  now,
  zone,
  status,
  editing,
  selection,
  handlers,
}: {
  items: PlanItem[];
  placements: TablePlacement[];
  tables: Map<string, SalleTable>;
  servers: Map<string, Server>;
  view: ViewMode;
  now: number;
  /** Filtres : « all » ou l'identifiant de la zone / du statut à mettre en avant. */
  zone: string;
  status: string;
  editing: boolean;
  selection: Selection | null;
  handlers: LayerHandlers;
}) {
  return (
    <>
      {items.map((item) => (
        <PlanDecor
          key={item.id}
          item={item}
          selected={selection?.kind === "item" && selection.id === item.id}
          editable={editing}
          handlers={handlers}
        />
      ))}
      {placements.map((placement) => {
        const table = tables.get(placement.id);
        if (!table) return null;
        return (
          <PlanTable
            key={placement.id}
            placement={placement}
            table={table}
            server={(table.serverId && servers.get(table.serverId)) || null}
            view={view}
            now={now}
            dimmed={
              !editing &&
              ((zone !== "all" && (table.cameraId ?? NO_CAMERA) !== zone) ||
                (status !== "all" && displayStatus(table) !== status))
            }
            selected={selection?.kind === "table" && selection.id === placement.id}
            editable={editing}
            handlers={handlers}
          />
        );
      })}
    </>
  );
});
