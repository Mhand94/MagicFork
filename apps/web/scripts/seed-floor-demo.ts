/**
 * Simulation d'un service en cours sur le « Restaurant Démo ».
 *
 * Usage : pnpm db:seed-floor                 la salle de la maquette : 12 tables, un bar, une table
 *                                            réservée, une table d'anniversaire
 *         pnpm db:seed-floor --tables 500    une très grande salle de 500 tables, pour éprouver le plan
 *
 * À lancer après pnpm db:seed.
 *
 * ATTENTION : remplace le plan de salle du restaurant de démonstration et l'état de ses tables, et
 * supprime ses tables sans caméra qui ne font pas partie de la simulation choisie. Refuse de
 * s'exécuter hors base locale. Si le service vision tourne, il reprend ensuite la main sur
 * l'occupation des tables qu'il suit (T1 à T6).
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";

import postgres from "postgres";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL manquante : complétez apps/web/.env.local.");

const host = new URL(databaseUrl).hostname;
if (process.env.NODE_ENV === "production" || !["127.0.0.1", "localhost", "::1"].includes(host)) {
  console.error("❌ Script réservé au développement sur une base locale.");
  process.exit(1);
}

const RESTAURANT_NAME = "Restaurant Démo";

type Step = "served" | "urgent" | "reserved";
type Shape = "rect" | "round";

type DemoTable = {
  label: string;
  seats: number;
  shape: Shape;
  /** Plateau de la table sur le plan (unités de plan). */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Personnes installées (0 : table libre). */
  people: number;
  /** Minutes écoulées depuis l'installation. */
  elapsedMin?: number;
  step?: Step;
  guest?: string;
  server?: string;
  spend?: number;
  reservedAt?: string;
  note?: string;
};

type DemoItem = {
  id: string;
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string | null;
  floor: null;
};

const item = (
  kind: string,
  x: number,
  y: number,
  width: number,
  height: number,
  label: string | null = null,
): DemoItem => ({ id: randomUUID(), kind, x, y, width, height, label, floor: null });

/** Même règle que l'application : un pion rond jusqu'à 4 couverts, une table longue au-delà. */
function shapeFor(seats: number): { shape: Shape; width: number; height: number } {
  if (seats <= 4) {
    const diameter = 58 + seats * 3;
    return { shape: "round", width: diameter, height: diameter };
  }
  const top = Math.ceil((seats - 2) / 2);
  return { shape: "rect", width: Math.max(70, top * 34 + 26), height: 66 };
}

/** Table centrée sur (cx, cy). */
function at(
  label: string,
  seats: number,
  cx: number,
  cy: number,
): Pick<DemoTable, "label" | "seats" | "shape" | "x" | "y" | "width" | "height"> {
  const shape = shapeFor(seats);
  return {
    label,
    seats,
    ...shape,
    x: Math.round(cx - shape.width / 2),
    y: Math.round(cy - shape.height / 2),
  };
}

/* ------------------------------------------------------------------ la salle de la maquette (12 tables) */

function mockupRoom(): { tables: DemoTable[]; items: DemoItem[] } {
  const tables: DemoTable[] = [
    {
      ...at("T1", 2, 206, 171),
      people: 2,
      elapsedMin: 55,
      guest: "Lefèvre",
      server: "Léa",
      spend: 74,
    },
    {
      ...at("T2", 4, 394, 172),
      people: 4,
      elapsedMin: 70,
      guest: "Martin",
      server: "Hugo",
      spend: 128,
    },
    {
      ...at("T3", 4, 578, 172),
      people: 4,
      elapsedMin: 55,
      guest: "Bernard",
      server: "Léa",
      spend: 96,
    },
    { ...at("T4", 4, 762, 173), people: 4, elapsedMin: 8, step: "urgent", guest: "Dubois", server: "Hugo" },
    {
      ...at("T5", 2, 244, 346),
      people: 2,
      elapsedMin: 20,
      step: "served",
      guest: "Moreau",
      server: "Inès",
      spend: 52,
    },
    {
      ...at("T6", 2, 474, 346),
      people: 0,
      step: "reserved",
      reservedAt: "20:45",
      guest: "Laurent",
      server: "Inès",
    },
    {
      ...at("T7", 4, 715, 347),
      people: 4,
      elapsedMin: 30,
      guest: "Simon",
      server: "Hugo",
      spend: 64,
    },
    {
      ...at("T8", 8, 603, 512),
      people: 7,
      elapsedMin: 95,
      guest: "Garcia",
      server: "Léa",
      spend: 412,
      note: "Anniversaire",
    },
    {
      ...at("E1", 4, 1051, 194),
      people: 4,
      elapsedMin: 50,
      step: "served",
      guest: "Roux",
      server: "Tom",
      spend: 118,
    },
    {
      ...at("E2", 2, 1231, 196),
      people: 2,
      elapsedMin: 25,
      guest: "Fournier",
      server: "Tom",
      spend: 38,
    },
    {
      ...at("E3", 6, 1060, 404),
      people: 6,
      elapsedMin: 65,
      guest: "Girard",
      server: "Tom",
      spend: 236,
    },
    { ...at("E4", 4, 1247, 405), people: 0 },
  ];
  const items = [
    item("label", 421, 27, 110, 48, "Salle"),
    item("label", 1052, 27, 137, 48, "Terrasse"),
    item("bar", 78, 457, 268, 64, "Bar"),
    item("booth", 60, 70, 66, 66),
    item("booth", 60, 150, 66, 66),
  ];
  return { tables, items };
}

/* ------------------------------------------------------------------ une très grande salle */

/** Générateur pseudo-aléatoire à graine fixe : la même simulation à chaque lancement. */
function mulberry32(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GUESTS = [
  "Martin",
  "Bernard",
  "Dubois",
  "Thomas",
  "Robert",
  "Richard",
  "Petit",
  "Durand",
  "Leroy",
  "Moreau",
  "Simon",
  "Laurent",
  "Lefèvre",
  "Michel",
  "Garcia",
  "David",
  "Bertrand",
  "Roux",
  "Vincent",
  "Fournier",
  "Morel",
  "Girard",
  "André",
  "Mercier",
  "Dupont",
  "Lambert",
  "Bonnet",
  "François",
  "Martinez",
  "Legrand",
];
const SERVERS = [
  "Léa",
  "Hugo",
  "Inès",
  "Tom",
  "Chloé",
  "Lucas",
  "Manon",
  "Nathan",
  "Camille",
  "Jules",
  "Sarah",
  "Enzo",
];
const SEATS = [2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 8];

const SECTION_COLUMNS = 7;
const SECTION_ROWS = 6;
const CELL_WIDTH = 150;
const CELL_HEIGHT = 150;
const SECTION_GAP = 190;
const SECTION_HEADER = 70;

function bigRoom(count: number): { tables: DemoTable[]; items: DemoItem[] } {
  const random = mulberry32(20261129);
  function pick<T>(values: T[]): T {
    return values[Math.floor(random() * values.length)]!;
  }
  const perSection = SECTION_COLUMNS * SECTION_ROWS;
  const sections = Math.ceil(count / perSection);
  // Une grille de sections à peu près deux fois plus large que haute, comme un écran.
  const perRow = Math.max(1, Math.ceil(Math.sqrt(sections * 1.7)));
  const sectionWidth = SECTION_COLUMNS * CELL_WIDTH;
  const sectionHeight = SECTION_ROWS * CELL_HEIGHT;

  const tables: DemoTable[] = [];
  const items: DemoItem[] = [];

  for (let index = 0; index < count; index += 1) {
    const section = Math.floor(index / perSection);
    const slot = index % perSection;
    const letter =
      String.fromCharCode(65 + (section % 26)) + (section >= 26 ? String(Math.floor(section / 26)) : "");
    const originX = (section % perRow) * (sectionWidth + SECTION_GAP);
    const originY = Math.floor(section / perRow) * (sectionHeight + SECTION_HEADER + SECTION_GAP);
    if (slot === 0) {
      items.push(item("label", originX, originY, sectionWidth, 48, `Salle ${letter}`));
    }

    // Les six premières places reprennent les tables suivies par les caméras (T1 à T6).
    const label = index < 6 ? `T${index + 1}` : `${letter}${slot + 1}`;
    const seats = pick(SEATS);
    const base = at(
      label,
      seats,
      originX + (slot % SECTION_COLUMNS) * CELL_WIDTH + CELL_WIDTH / 2,
      originY + SECTION_HEADER + Math.floor(slot / SECTION_COLUMNS) * CELL_HEIGHT + CELL_HEIGHT / 2 - 14,
    );

    const roll = random();
    const guest = pick(GUESTS);
    const server = SERVERS[section % SERVERS.length]!;
    if (roll < 0.2) {
      tables.push({ ...base, people: 0 });
    } else if (roll < 0.26) {
      const hour = 20 + Math.floor(random() * 2);
      const minute = pick(["00", "15", "30", "45"]);
      tables.push({ ...base, people: 0, step: "reserved", reservedAt: `${hour}:${minute}`, guest, server });
    } else {
      const people = Math.max(1, seats - Math.floor(random() * 2));
      const stage = random();
      const [step, minMinutes, maxMinutes]: [Step | undefined, number, number] =
        stage < 0.6 ? [undefined, 1, 60] : stage < 0.96 ? ["served", 30, 110] : ["urgent", 12, 30];
      const elapsedMin = Math.round(minMinutes + random() * (maxMinutes - minMinutes));
      tables.push({
        ...base,
        people,
        elapsedMin,
        guest,
        server,
        ...(step ? { step } : {}),
        ...(step === "served" ? { spend: Math.round(people * (18 + random() * 34)) } : {}),
        ...(random() < 0.025 ? { note: "Anniversaire" } : {}),
      });
    }
  }

  return { tables, items };
}

/* ------------------------------------------------------------------ écriture en base */

const argument = process.argv.slice(2).filter((value) => value !== "--");
const flag = argument.indexOf("--tables");
const requested = flag >= 0 ? Number(argument[flag + 1]) : 0;
if (flag >= 0 && (!Number.isInteger(requested) || requested < 7 || requested > 2000)) {
  console.error("❌ --tables attend un nombre entier entre 7 et 2000.");
  process.exit(1);
}

const { tables: TABLES, items: ITEMS } = requested ? bigRoom(requested) : mockupRoom();
const sql = postgres(databaseUrl, { max: 1 });

try {
  await sql.begin(async (tx) => {
    const [restaurant] = await tx<{ id: string }[]>`
      select id from restaurants where name = ${RESTAURANT_NAME} limit 1`;
    if (!restaurant) throw new Error(`« ${RESTAURANT_NAME} » introuvable : lancez d'abord pnpm db:seed.`);

    // Les tables ajoutées par une simulation précédente (sans caméra) ne font plus partie de la salle.
    await tx`
      delete from dining_tables
      where restaurant_id = ${restaurant.id} and camera_id is null
        and not (label = any(${TABLES.map((table) => table.label)}))`;

    const placements = [];
    for (const table of TABLES) {
      // Les tables suivies par une caméra existent déjà (pnpm db:seed) : on ne touche qu'à leurs couverts.
      const [row] = await tx<{ id: string }[]>`
        insert into dining_tables (restaurant_id, label, seats)
        values (${restaurant.id}, ${table.label}, ${table.seats})
        on conflict (restaurant_id, label) do update set seats = excluded.seats, name = null
        returning id`;

      const { step, guest, server, spend, reservedAt, note } = table;
      const service = Object.fromEntries(
        Object.entries({ step, guest, server, spend, reservedAt, note }).filter(
          ([, value]) => value !== undefined,
        ),
      );
      const occupied = table.people > 0;
      const since = occupied ? new Date(Date.now() - (table.elapsedMin ?? 0) * 60_000) : null;
      await tx`
        insert into table_status (table_id, restaurant_id, status, people, occupied_since, service, updated_at)
        values (
          ${row!.id}, ${restaurant.id}, ${occupied ? "occupied" : "free"}, ${table.people}, ${since},
          ${Object.keys(service).length > 0 ? tx.json(service) : null}, now()
        )
        on conflict (table_id) do update set
          status = excluded.status, people = excluded.people, occupied_since = excluded.occupied_since,
          service = excluded.service, updated_at = excluded.updated_at`;

      placements.push({
        id: row!.id,
        x: table.x,
        y: table.y,
        width: table.width,
        height: table.height,
        shape: table.shape,
        color: null,
      });
    }

    const plan = { version: 1, tables: placements, items: ITEMS };
    await tx`update restaurants set floor_plan = ${tx.json(plan)} where id = ${restaurant.id}`;
  });

  console.log(
    `\n✅ Service simulé sur « ${RESTAURANT_NAME} » : ${TABLES.length} tables, plan de salle remplacé.\n`,
  );
} finally {
  await sql.end();
}
