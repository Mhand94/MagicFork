/**
 * Données de démonstration du module « Vision des tables ».
 *
 * Usage : pnpm db:seed                         (idempotent)
 *         pnpm db:seed --rotate-key            (nouvelles clés pour les caméras de démo)
 *         pnpm db:seed --rotate-key --write-env (écrit les clés dans apps/vision/.env*, sans les afficher)
 *
 * Crée « Restaurant Démo », 2 caméras et 6 tables :
 *   - Salle principale : T1, T2, T3   (fichier de configuration apps/vision/.env)
 *   - Mezzanine        : T4, T5, T6   (fichier de configuration apps/vision/.env.mezzanine)
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import postgres from "postgres";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL manquante : complétez apps/web/.env.local.");

const RESTAURANT_NAME = "Restaurant Démo";
const VISION_DIR = join("..", "vision");

const CAMERAS = [
  {
    name: "Salle principale",
    previousNames: ["Caméra salle"],
    envFile: ".env",
    zonesFile: "config/zones.salle-principale.json",
    tables: [
      { label: "T1", seats: 2 },
      { label: "T2", seats: 2 },
      { label: "T3", seats: 4 },
    ],
  },
  {
    name: "Mezzanine",
    previousNames: [],
    envFile: ".env.mezzanine",
    zonesFile: "config/zones.mezzanine.json",
    tables: [
      { label: "T4", seats: 4 },
      { label: "T5", seats: 2 },
      { label: "T6", seats: 2 },
    ],
  },
];

const rotateKey = process.argv.includes("--rotate-key");
const writeEnv = process.argv.includes("--write-env");
const sql = postgres(databaseUrl, { max: 1 });

function newCameraKey() {
  const key = `vk_${randomBytes(32).toString("base64url")}`;
  return { key, hash: createHash("sha256").update(key).digest("hex") };
}

/**
 * Zones des tables dans l'image de la caméra (zones.json du service vision), au format que le service
 * envoie avec son signal de présence : le plan de salle peut ainsi être créé sans attendre son démarrage.
 */
function readLayout(zonesFile: string) {
  const target = join(VISION_DIR, zonesFile);
  if (!existsSync(target)) return null;
  const zones = JSON.parse(readFileSync(target, "utf8")) as {
    resolution: [number, number];
    tables: { label: string; polygon: [number, number][] }[];
  };
  return {
    resolution: zones.resolution,
    tables: zones.tables.map(({ label, polygon }) => ({ label, polygon })),
    updatedAt: new Date().toISOString(),
  };
}

/** Écrit la clé dans le fichier .env du service vision (créé à partir de .env.example s'il manque). */
function writeKeyToEnvFile(envFile: string, key: string) {
  const target = join(VISION_DIR, envFile);
  const base = existsSync(target)
    ? readFileSync(target, "utf8")
    : readFileSync(join(VISION_DIR, ".env.example"), "utf8");
  const line = `VISION_CAMERA_KEY=${key}`;
  const content = /^VISION_CAMERA_KEY=.*$/m.test(base)
    ? base.replace(/^VISION_CAMERA_KEY=.*$/m, line)
    : `${base.trimEnd()}\n${line}\n`;
  writeFileSync(target, content, "utf8");
  return target;
}

try {
  const results = await sql.begin(async (tx) => {
    let [restaurant] = await tx<{ id: string }[]>`
      select id from restaurants where name = ${RESTAURANT_NAME} limit 1`;
    if (!restaurant) {
      [restaurant] = await tx<{ id: string }[]>`
        insert into restaurants (name) values (${RESTAURANT_NAME}) returning id`;
    }
    const restaurantId = restaurant!.id;
    const output: { name: string; id: string; key: string | null; envFile: string; tables: string[] }[] = [];

    for (const camera of CAMERAS) {
      const names = [camera.name, ...camera.previousNames];
      let [row] = await tx<{ id: string }[]>`
        select id from cameras where restaurant_id = ${restaurantId} and name = any(${names})
        order by created_at limit 1`;
      let key: string | null = null;
      if (!row) {
        const generated = newCameraKey();
        key = generated.key;
        [row] = await tx<{ id: string }[]>`
          insert into cameras (restaurant_id, name, api_key_hash)
          values (${restaurantId}, ${camera.name}, ${generated.hash}) returning id`;
      } else {
        await tx`update cameras set name = ${camera.name} where id = ${row.id}`;
        if (rotateKey) {
          const generated = newCameraKey();
          key = generated.key;
          await tx`update cameras set api_key_hash = ${generated.hash} where id = ${row.id}`;
        }
      }

      const layout = readLayout(camera.zonesFile);
      if (layout) await tx`update cameras set layout = ${tx.json(layout)} where id = ${row!.id}`;

      for (const table of camera.tables) {
        const [tableRow] = await tx<{ id: string }[]>`
          insert into dining_tables (restaurant_id, label, seats, camera_id)
          values (${restaurantId}, ${table.label}, ${table.seats}, ${row!.id})
          on conflict (restaurant_id, label) do update set seats = excluded.seats, camera_id = excluded.camera_id
          returning id`;
        await tx`
          insert into table_status (table_id, restaurant_id) values (${tableRow!.id}, ${restaurantId})
          on conflict (table_id) do nothing`;
      }

      output.push({
        name: camera.name,
        id: row!.id,
        key,
        envFile: camera.envFile,
        tables: camera.tables.map((table) => table.label),
      });
    }
    return { restaurantId, cameras: output };
  });

  console.log(`\n✅ ${RESTAURANT_NAME} prêt · restaurant_id ${results.restaurantId}`);
  for (const camera of results.cameras) {
    console.log(`\n📷 ${camera.name} (${camera.tables.join(", ")}) · camera_id ${camera.id}`);
    if (!camera.key) {
      console.log("   Clé inchangée (relancez avec --rotate-key pour en générer une nouvelle).");
    } else if (writeEnv) {
      console.log(`   🔑 Nouvelle clé écrite dans ${writeKeyToEnvFile(camera.envFile, camera.key)}`);
    } else {
      console.log(`   🔑 Clé (affichée une seule fois, à mettre dans apps/vision/${camera.envFile}) :`);
      console.log(`   VISION_CAMERA_KEY=${camera.key}`);
    }
  }
  console.log("\nÉtape suivante : pnpm db:attach-user <votre-email>\n");
} finally {
  await sql.end();
}
