"use client";

import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import type { Bounds } from "@/lib/floor-plan";

/**
 * Navigation dans le plan de salle : on se promène DANS la salle.
 *
 * La vue ne sort jamais de la salle : on la fait glisser pour avancer, on zoome à la molette (autour
 * du pointeur), au pincement, au double-clic ou au clavier, et le dézoom s'arrête quand toute la
 * salle est visible. Une petite salle tient en entier et reste donc immobile ; une grande salle
 * (des centaines de tables) s'ouvre à une échelle lisible et se parcourt.
 *
 * `view` est la transformation appliquée au plan : translation (x, y) en pixels d'écran, puis
 * échelle k.
 */

export type MapView = { x: number; y: number; k: number };

type Size = { width: number; height: number };

/**
 * Place laissée libre au bord de la vue, en pixels de maquette (--u) : les barres flottantes posées
 * sur la carte ne doivent pas recouvrir les tables du bord.
 */
export type Insets = { top: number; right: number; bottom: number; left: number };

const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Marge autour du plan, en unités de plan : les tables du bord ne collent pas au cadre. */
const ROOM_MARGIN = 70;
/** Échelle à laquelle une table se lit confortablement : c'est celle d'ouverture d'une grande salle. */
const READABLE_SCALE = 0.85;
/** Une toute petite salle n'est pas agrandie au-delà de cette échelle. */
const OVERVIEW_MAX_SCALE = 1.5;
const MAX_SCALE = 3;
/** Dans l'éditeur, on peut sortir de la salle de cette distance (unités de plan) pour l'agrandir. */
const EDIT_MARGIN = 900;
const DRAG_THRESHOLD = 4;
const ANIMATION_MS = 260;
const KEY_PAN = 90;

type Area = { left: number; top: number; width: number; height: number };

/** Partie de la vue où le plan peut s'afficher, une fois retirée la place des barres flottantes. */
function freeArea(size: Size, insets: Insets, coveredRight: number): Area {
  // Même unité que l'interface (voir --u dans globals.css).
  const unit = Math.max(0.6, Math.min(window.innerWidth / 1672, window.innerHeight / 941));
  const left = insets.left * unit;
  const top = insets.top * unit;
  return {
    left,
    top,
    width: Math.max(80, size.width - left - Math.max(insets.right * unit, coveredRight)),
    height: Math.max(80, size.height - top - insets.bottom * unit),
  };
}

const room = (bounds: Bounds, margin: number): Bounds => ({
  x: bounds.x - margin,
  y: bounds.y - margin,
  width: bounds.width + margin * 2,
  height: bounds.height + margin * 2,
});

/** Échelle à laquelle toute la salle est visible. */
function overviewScale(area: Area, space: Bounds) {
  return Math.min(OVERVIEW_MAX_SCALE, area.width / space.width, area.height / space.height);
}

/**
 * Garde la vue dans la salle : sur un axe où la salle dépasse, on ne voit jamais au-delà de ses
 * bords ; sur un axe où elle tient en entier, elle reste centrée.
 */
function clampView(view: MapView, area: Area, space: Bounds): MapView {
  const axis = (position: number, start: number, length: number, origin: number, extent: number) => {
    const content = extent * view.k;
    if (content <= length) return start + (length - content) / 2 - origin * view.k;
    return Math.min(start - origin * view.k, Math.max(start + length - (origin + extent) * view.k, position));
  };
  return {
    k: view.k,
    x: axis(view.x, area.left, area.width, space.x, space.width),
    y: axis(view.y, area.top, area.height, space.y, space.height),
  };
}

export function useMapView({
  bounds,
  insets = NO_INSETS,
  editing = false,
  onBackgroundClick,
}: {
  /** Rectangle englobant le plan (unités de plan). */
  bounds: Bounds;
  insets?: Insets;
  /** Éditeur : on peut sortir de la salle pour l'agrandir, et dézoomer plus loin. */
  editing?: boolean;
  onBackgroundClick?: () => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<MapView | null>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [animating, setAnimating] = useState(false);
  const [panning, setPanning] = useState(false);

  const sizeRef = useRef<Size>({ width: 0, height: 0 });
  const scaleRef = useRef(1);
  /** Vrai tant que la vue montre toute la salle (elle suit alors la taille de la fenêtre). */
  const overview = useRef(false);
  /** Largeur (pixels d'écran) recouverte à droite par le volet de détail, quand il est ouvert. */
  const coveredRight = useRef(0);
  const animationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ startX: number; startY: number; moved: boolean } | null>(null);

  useEffect(() => {
    scaleRef.current = view?.k ?? 1;
  }, [view]);

  useEffect(
    () => () => {
      if (animationTimer.current) clearTimeout(animationTimer.current);
    },
    [],
  );

  const animate = useCallback(() => {
    setAnimating(true);
    if (animationTimer.current) clearTimeout(animationTimer.current);
    animationTimer.current = setTimeout(() => setAnimating(false), ANIMATION_MS);
  }, []);

  /** Géométrie courante : la zone libre de la vue, la salle, et l'échelle où elle tient en entier. */
  const measure = useCallback(
    (target: Bounds = bounds) => {
      const area = freeArea(sizeRef.current, insets, coveredRight.current);
      const space = room(target, editing ? EDIT_MARGIN : ROOM_MARGIN);
      const fitsAt = overviewScale(area, room(target, ROOM_MARGIN));
      return { area, space, fitsAt, minScale: editing ? fitsAt * 0.5 : fitsAt };
    },
    [bounds, insets, editing],
  );

  /** Vue d'ensemble : toute la salle, centrée. */
  const showAll = useCallback(
    (target: Bounds = bounds): MapView => {
      const { area, fitsAt } = measure(target);
      return clampView({ k: fitsAt, x: 0, y: 0 }, area, room(target, ROOM_MARGIN));
    },
    [bounds, measure],
  );

  /** Cadre toute la salle. `target` permet de cadrer un plan qui vient d'être remplacé. */
  const fit = useCallback(
    (target: Bounds = bounds) => {
      if (sizeRef.current.width === 0) return;
      overview.current = true;
      animate();
      setView(showAll(target));
    },
    [bounds, animate, showAll],
  );

  // Suit la taille du cadre. À l'ouverture : toute la salle si elle se lit à cette échelle, sinon
  // une échelle lisible, calée sur le coin haut-gauche de la salle.
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      sizeRef.current = { width: entry.contentRect.width, height: entry.contentRect.height };
      if (sizeRef.current.width === 0 || sizeRef.current.height === 0) return;
      setSize(sizeRef.current);
      setView((current) => {
        const { area, space, fitsAt } = measure();
        if (!current) {
          if (fitsAt >= READABLE_SCALE || editing) {
            overview.current = true;
            return showAll();
          }
          overview.current = false;
          return clampView({ k: READABLE_SCALE, x: Infinity, y: Infinity }, area, space);
        }
        return overview.current ? showAll() : clampView(current, area, space);
      });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure, showAll, editing]);

  const zoomAt = useCallback(
    (clientX: number, clientY: number, factor: number) => {
      const element = viewportRef.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      setView((current) => {
        if (!current) return current;
        const { area, space, minScale } = measure();
        const k = Math.min(MAX_SCALE, Math.max(minScale, current.k * factor));
        const ratio = k / current.k;
        overview.current = k <= minScale * 1.001 && !editing;
        return clampView(
          { k, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio },
          area,
          space,
        );
      });
    },
    [measure, editing],
  );

  const zoomCenter = useCallback(
    (factor: number) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return;
      animate();
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
    },
    [animate, zoomAt],
  );

  const panBy = useCallback(
    (dx: number, dy: number) => {
      setView((current) => {
        if (!current) return current;
        const { area, space } = measure();
        const next = clampView({ ...current, x: current.x + dx, y: current.y + dy }, area, space);
        if (next.x !== current.x || next.y !== current.y) overview.current = false;
        return next;
      });
    },
    [measure],
  );

  // Molette : écouteur non passif, pour empêcher la page de défiler pendant le zoom.
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY;
      // ctrlKey : pincement sur un pavé tactile (deltas plus petits).
      zoomAt(event.clientX, event.clientY, Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0016)));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      gesture.current = { startX: event.clientX, startY: event.clientY, moved: false };
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const points = pointers.current;

    if (points.size >= 2) {
      // Pincement : l'écart entre les deux doigts donne le zoom, leur milieu le déplacement.
      const [first, second] = [...points.entries()];
      if (!first || !second) return;
      const other = first[0] === event.pointerId ? second[1] : first[1];
      const before = Math.hypot(previous.x - other.x, previous.y - other.y);
      const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      points.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (before > 0) zoomAt((event.clientX + other.x) / 2, (event.clientY + other.y) / 2, after / before);
      panBy((event.clientX - previous.x) / 2, (event.clientY - previous.y) / 2);
      return;
    }

    const current = gesture.current;
    if (!current) return;
    if (!current.moved) {
      if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < DRAG_THRESHOLD) return;
      current.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setPanning(true);
    }
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    panBy(event.clientX - previous.x, event.clientY - previous.y);
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size === 0) {
      // Un simple clic sur le fond (sans déplacement) : sert à désélectionner.
      const clicked = event.type === "pointerup" && gesture.current && !gesture.current.moved;
      if (clicked && event.target === event.currentTarget) {
        onBackgroundClick?.();
        // Le volet de détail se referme : la vue revient dans la salle.
        if (coveredRight.current > 0) settle();
      }
      gesture.current = null;
      setPanning(false);
    }
  };

  const onDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest("button")) return;
    animate();
    zoomAt(event.clientX, event.clientY, event.shiftKey ? 1 / 1.7 : 1.7);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => panBy(KEY_PAN, 0),
      ArrowRight: () => panBy(-KEY_PAN, 0),
      ArrowUp: () => panBy(0, KEY_PAN),
      ArrowDown: () => panBy(0, -KEY_PAN),
      "+": () => zoomCenter(1.4),
      "=": () => zoomCenter(1.4),
      "-": () => zoomCenter(1 / 1.4),
      "0": () => fit(),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    if (event.key.startsWith("Arrow")) animate();
    action();
  };

  /** Zoom courant, pour les gestes de l'éditeur (lu au moment du geste, pas pendant le rendu). */
  const getScale = useCallback(() => scaleRef.current, []);

  /** Point du plan (unités de plan) affiché au centre de la vue. */
  const viewCenter = () => {
    const current = view ?? { x: 0, y: 0, k: 1 };
    return {
      x: (sizeRef.current.width / 2 - current.x) / current.k,
      y: (sizeRef.current.height / 2 - current.y) / current.k,
    };
  };

  /** Amène un point du plan au centre de la vue (clic sur la mini-carte). */
  const centerOn = (worldX: number, worldY: number) => {
    setView((current) => {
      if (!current) return current;
      const { area, space } = measure();
      overview.current = false;
      return clampView(
        {
          k: current.k,
          x: area.left + area.width / 2 - worldX * current.k,
          y: area.top + area.height / 2 - worldY * current.k,
        },
        area,
        space,
      );
    });
  };

  /**
   * Le volet de détail s'ouvre et recouvre la droite de la vue (`covered` pixels d'écran) : la
   * table choisie est ramenée dans la partie restée visible si elle se trouvait dessous.
   */
  const reveal = (worldX: number, worldY: number, covered: number) => {
    coveredRight.current = covered;
    if (!view) return;
    const visible = sizeRef.current.width - covered;
    const screenX = view.x + worldX * view.k;
    const screenY = view.y + worldY * view.k;
    const margin = 90;
    const inside =
      screenX > margin &&
      screenX < visible - margin &&
      screenY > margin &&
      screenY < sizeRef.current.height - margin;
    if (inside) return;
    animate();
    // Décalage provisoire : il peut sortir de la salle, `settle` remettra la vue en place.
    setView({
      k: view.k,
      x: view.x + visible / 2 - screenX,
      y: view.y + sizeRef.current.height / 2 - screenY,
    });
  };

  /** Le volet se referme : la vue revient dans la salle (ou sur la vue d'ensemble). */
  const settle = () => {
    coveredRight.current = 0;
    animate();
    setView((current) => {
      if (!current) return current;
      if (overview.current) return showAll();
      const { area, space } = measure();
      return clampView(current, area, space);
    });
  };

  // Calculé à partir de l'état (pas des références) : sert seulement à savoir si la salle déborde.
  const fitsAt = size.width > 0 ? overviewScale(freeArea(size, insets, 0), room(bounds, ROOM_MARGIN)) : 0;

  return {
    viewportRef,
    view,
    size,
    /** Vrai quand la salle déborde de la vue : il y a de quoi se promener. */
    roaming: view !== null && view.k > fitsAt * 1.02,
    animating,
    panning,
    fit,
    zoomIn: () => zoomCenter(1.4),
    zoomOut: () => zoomCenter(1 / 1.4),
    getScale,
    viewCenter,
    centerOn,
    reveal,
    settle,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onDoubleClick,
      onKeyDown,
    },
  };
}
