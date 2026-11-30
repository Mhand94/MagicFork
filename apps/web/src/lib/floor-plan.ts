import { z } from "zod";

/**
 * Plan de salle : la géométrie (où sont les tables, les murs, le bar…), indépendante de l'état des
 * tables. Module partagé serveur / navigateur, sans accès à la base.
 *
 * Les coordonnées sont en unités de plan (1 unité = 1 px au zoom 100 %). Le plan n'a pas de taille
 * fixe : la vue se déplace et zoome comme une carte.
 */

export const TABLE_SHAPES = ["rect", "round"] as const;
export type TableShape = (typeof TABLE_SHAPES)[number];

/** Couleurs de repère proposées pour une table (indépendantes de son statut). */
export const TABLE_COLORS = ["#e6b93a", "#e07a5f", "#d97aa6", "#9b8cf0", "#5aa9e6", "#4cc46a"] as const;

/** Éléments de décor qu'on peut poser sur le plan. */
export const ITEM_KINDS = ["room", "wall", "bar", "booth", "door", "plant", "label"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const FLOORS = ["wood", "tile", "plain"] as const;
export type Floor = (typeof FLOORS)[number];

const coordinate = z.number().finite().min(-20_000).max(20_000);
const length = z.number().finite().min(8).max(6_000);

const placementSchema = z.object({
  /** Identifiant de la table en base (dining_tables.id). */
  id: z.uuid(),
  /** Plateau de la table (sans les chaises). */
  x: coordinate,
  y: coordinate,
  width: length,
  height: length,
  shape: z.enum(TABLE_SHAPES),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .nullable(),
});

const itemSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(ITEM_KINDS),
  x: coordinate,
  y: coordinate,
  width: length,
  height: length,
  label: z.string().max(60).nullable(),
  /** Revêtement du sol (pièces uniquement). */
  floor: z.enum(FLOORS).nullable(),
});

export const floorPlanSchema = z.object({
  version: z.literal(1),
  // Dimensionné pour de très grandes salles (plusieurs centaines de tables).
  tables: z.array(placementSchema).max(3000),
  items: z.array(itemSchema).max(3000),
});

export type TablePlacement = z.infer<typeof placementSchema>;
export type PlanItem = z.infer<typeof itemSchema>;
export type FloorPlan = z.infer<typeof floorPlanSchema>;

export type Bounds = { x: number; y: number; width: number; height: number };

export const EMPTY_PLAN: FloorPlan = { version: 1, tables: [], items: [] };

/* ------------------------------------------------------------------ tables */

/** Nombre de chaises par côté : haut, droite, bas, gauche. */
export type Chairs = [number, number, number, number];

const DEFAULT_SEATS = 4;

/** Répartition des chaises autour d'une table rectangulaire d'après le nombre de couverts. */
export function chairsFor(seats: number | null): Chairs {
  const count = Math.max(1, Math.min(seats ?? DEFAULT_SEATS, 16));
  const side = count >= 4 ? 1 : 0;
  const rest = count - side * 2;
  return [Math.ceil(rest / 2), side, Math.floor(rest / 2), side];
}

/** Forme par défaut : un pion rond jusqu'à 4 couverts, une table longue au-delà. */
export function defaultShape(seats: number | null): TableShape {
  return (seats ?? DEFAULT_SEATS) <= 4 ? "round" : "rect";
}

/** Taille par défaut du plateau d'après le nombre de couverts et la forme. */
export function tableSize(seats: number | null, shape: TableShape): { width: number; height: number } {
  const count = Math.max(1, Math.min(seats ?? DEFAULT_SEATS, 16));
  if (shape === "round") {
    const diameter = 58 + Math.min(count, 12) * 3;
    return { width: diameter, height: diameter };
  }
  const [top] = chairsFor(count);
  return { width: Math.max(70, top * 34 + 26), height: 66 };
}

/* ------------------------------------------------------------------ création automatique */

/** Ce qu'une caméra voit : la zone de chaque table dans son image (transmis par le service vision). */
export type CameraLayout = {
  resolution: [number, number];
  tables: { label: string; polygon: [number, number][] }[];
  updatedAt: string;
};

export type CameraSource = { id: string; name: string; layout: CameraLayout | null };
export type TableSource = { id: string; label: string; seats: number | null; cameraId: string | null };

/** Largeur de la partie de la salle couverte par une caméra, et marge intérieure de la salle. */
const AREA_WIDTH = 480;
const AREA_PADDING = 64;
const AREA_MIN_HEIGHT = 300;
const CELL_WIDTH = 140;
const CELL_HEIGHT = 150;

const naturalOrder = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });

const newId = () => globalThis.crypto.randomUUID();

type Point = { x: number; y: number };

/**
 * Centre de chaque table dans la partie de la salle que couvre une caméra (`AREA_WIDTH` de large).
 * Si la caméra a transmis ses zones, la table est posée là où elle apparaît dans l'image ;
 * sinon (ou pour une table que la caméra ne connaît pas) elle est rangée en grille.
 */
function placeInArea(
  tables: TableSource[],
  layout: CameraLayout | null,
): { centers: Map<string, Point>; height: number } {
  const centers = new Map<string, Point>();
  const zones = new Map(layout?.tables.map((zone) => [zone.label, zone.polygon]) ?? []);
  const seen = tables.filter((table) => (zones.get(table.label)?.length ?? 0) >= 3);
  const inner = AREA_WIDTH - AREA_PADDING * 2;

  let height = AREA_MIN_HEIGHT;
  if (layout && seen.length > 0) {
    const [resolutionX, resolutionY] = layout.resolution;
    height = Math.max(AREA_MIN_HEIGHT, Math.round((AREA_WIDTH * resolutionY) / resolutionX));
    for (const table of seen) {
      const polygon = zones.get(table.label) ?? [];
      const xs = polygon.map(([x]) => x);
      const ys = polygon.map(([, y]) => y);
      const centerX = (Math.min(...xs) + Math.max(...xs)) / 2 / resolutionX;
      const centerY = (Math.min(...ys) + Math.max(...ys)) / 2 / resolutionY;
      centers.set(table.id, {
        x: AREA_PADDING + centerX * inner,
        y: AREA_PADDING + centerY * (height - AREA_PADDING * 2),
      });
    }
  }

  // Tables sans zone connue : en grille, sous celles que la caméra a situées.
  const rest = tables.filter((table) => !centers.has(table.id));
  if (rest.length > 0) {
    const columns = Math.min(3, rest.length);
    const rows = Math.ceil(rest.length / columns);
    const top = seen.length > 0 ? height - AREA_PADDING / 2 : AREA_PADDING / 2;
    rest.forEach((table, index) => {
      centers.set(table.id, {
        x: AREA_WIDTH / 2 + ((index % columns) - (columns - 1) / 2) * CELL_WIDTH,
        y: top + Math.floor(index / columns) * CELL_HEIGHT + CELL_HEIGHT / 2,
      });
    });
    height = Math.max(height, top + rows * CELL_HEIGHT + AREA_PADDING / 2);
  }

  return { centers, height };
}

/** Espace minimal laissé entre deux tables : sur les côtés, et dessous pour le texte écrit sous la table. */
const SPACING_X = 44;
const SPACING_Y = 62;

/**
 * Écarte les tables qui se chevauchent. Dans l'image d'une caméra, des tables voisines se
 * recouvrent souvent (perspective) : on les pousse l'une de l'autre, sans changer leur ordre.
 */
function spreadApart(tables: TablePlacement[]): TablePlacement[] {
  const boxes = tables.map((table) => ({ ...table }));
  for (let pass = 0; pass < 60; pass += 1) {
    let moved = false;
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const first = boxes[i]!;
        const second = boxes[j]!;
        const dx = second.x + second.width / 2 - (first.x + first.width / 2);
        const dy = second.y + second.height / 2 - (first.y + first.height / 2);
        const overlapX = (first.width + second.width) / 2 + SPACING_X - Math.abs(dx);
        const overlapY = (first.height + second.height) / 2 + SPACING_Y - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;
        moved = true;
        // On écarte dans la direction où il y a le moins à pousser, moitié chacune.
        if (overlapX <= overlapY) {
          const push = (overlapX / 2) * (dx >= 0 ? 1 : -1);
          first.x -= push;
          second.x += push;
        } else {
          const push = (overlapY / 2) * (dy >= 0 ? 1 : -1);
          first.y -= push;
          second.y += push;
        }
      }
    }
    if (!moved) break;
  }
  return boxes.map((box) => ({ ...box, x: Math.round(box.x), y: Math.round(box.y) }));
}

/**
 * Crée le plan à partir de ce que voient les caméras : UN seul plan pour tout le restaurant, sans
 * contour, où les tables de chaque caméra sont posées côte à côte, là où la caméra les voit. La taille
 * de chaque table vient de son nombre de couverts.
 *
 * L'image d'une caméra est une vue en perspective, pas une vue de dessus : les positions sont un
 * point de départ fidèle à l'ordre des tables, à ajuster ensuite dans l'éditeur.
 */
export function buildPlanFromCameras(cameras: CameraSource[], tables: TableSource[]): FloorPlan {
  const groups = [
    ...cameras.map((camera) => ({
      layout: camera.layout,
      tables: tables.filter((table) => table.cameraId === camera.id),
    })),
    {
      layout: null,
      tables: tables.filter((table) => !cameras.some((camera) => camera.id === table.cameraId)),
    },
  ].filter((group) => group.tables.length > 0);

  const plan: FloorPlan = { version: 1, tables: [], items: [] };
  if (groups.length === 0) return plan;

  const areas = groups.map((group) => {
    const sorted = [...group.tables].sort((a, b) => naturalOrder.compare(a.label, b.label));
    return { sorted, ...placeInArea(sorted, group.layout) };
  });
  const height = Math.max(...areas.map((area) => area.height));

  areas.forEach((area, index) => {
    const originX = index * AREA_WIDTH;
    // Chaque partie est centrée en hauteur dans la salle.
    const originY = (height - area.height) / 2;
    for (const table of area.sorted) {
      const center = area.centers.get(table.id) ?? { x: AREA_WIDTH / 2, y: area.height / 2 };
      const shape = defaultShape(table.seats);
      const size = tableSize(table.seats, shape);
      plan.tables.push({
        id: table.id,
        x: Math.round(originX + center.x - size.width / 2),
        y: Math.round(originY + center.y - size.height / 2),
        ...size,
        shape,
        color: null,
      });
    }
  });

  plan.tables = spreadApart(plan.tables);
  return plan;
}

/**
 * Remet un plan enregistré en phase avec les tables actuelles : les tables supprimées disparaissent
 * du plan, les nouvelles sont posées sous le plan (à ranger ensuite).
 */
export function reconcilePlan(plan: FloorPlan, tables: TableSource[]): FloorPlan {
  const known = new Set(tables.map((table) => table.id));
  const placed = new Set(plan.tables.map((table) => table.id));
  const missing = tables.filter((table) => !placed.has(table.id));
  const kept = plan.tables.filter((table) => known.has(table.id));
  if (missing.length === 0 && kept.length === plan.tables.length) return plan;

  const bounds = planBounds({ ...plan, tables: kept });
  const hasContent = kept.length > 0 || plan.items.length > 0;
  const top = hasContent ? bounds.y + bounds.height + 60 : 0;
  const left = hasContent ? bounds.x + 40 : 0;
  return {
    ...plan,
    tables: [
      ...kept,
      ...missing.map((table, index) => ({
        id: table.id,
        x: left + (index % 6) * CELL_WIDTH,
        y: top + Math.floor(index / 6) * CELL_HEIGHT,
        ...tableSize(table.seats, defaultShape(table.seats)),
        shape: defaultShape(table.seats),
        color: null,
      })),
    ],
  };
}

/* ------------------------------------------------------------------ décor */

const ITEM_DEFAULTS: Record<
  ItemKind,
  { width: number; height: number; label: string | null; floor: Floor | null }
> = {
  room: { width: 620, height: 420, label: null, floor: "plain" },
  wall: { width: 320, height: 12, label: null, floor: null },
  bar: { width: 280, height: 64, label: "Bar", floor: null },
  booth: { width: 84, height: 84, label: null, floor: null },
  door: { width: 90, height: 14, label: null, floor: null },
  plant: { width: 56, height: 56, label: null, floor: null },
  label: { width: 240, height: 48, label: "Zone", floor: null },
};

export const ITEM_LABELS: Record<ItemKind, string> = {
  room: "Pièce",
  wall: "Mur",
  bar: "Bar",
  booth: "Banquette",
  door: "Porte",
  plant: "Plante",
  label: "Texte",
};

/** Nouvel élément de décor, centré sur le point donné. */
export function newItem(kind: ItemKind, center: { x: number; y: number }): PlanItem {
  const defaults = ITEM_DEFAULTS[kind];
  return {
    id: newId(),
    kind,
    x: Math.round(center.x - defaults.width / 2),
    y: Math.round(center.y - defaults.height / 2),
    ...defaults,
  };
}

/* ------------------------------------------------------------------ géométrie */

const CHAIR_MARGIN = 14;
const CAPTION_MARGIN = 34;

/** Rectangle englobant tout le plan (tables, chaises, décor). */
export function planBounds(plan: FloorPlan): Bounds {
  const boxes = [
    ...plan.tables.map((table) => ({
      left: table.x - CHAIR_MARGIN,
      top: table.y - CHAIR_MARGIN,
      right: table.x + table.width + CHAIR_MARGIN,
      bottom: table.y + table.height + CAPTION_MARGIN,
    })),
    ...plan.items.map((item) => ({
      left: item.x,
      top: item.y,
      right: item.x + item.width,
      bottom: item.y + item.height,
    })),
  ];
  if (boxes.length === 0) return { x: 0, y: 0, width: 900, height: 500 };

  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  const right = Math.max(...boxes.map((box) => box.right));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  return { x: left, y: top, width: right - left, height: bottom - top };
}
