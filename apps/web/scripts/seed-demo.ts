/**
 * Données de démonstration du module « Vision des tables ».
 * Usage : pnpm db:seed            (idempotent)
 *         pnpm db:seed --rotate-key   (génère une nouvelle clé pour la caméra de démo)
 *
 * Crée « Restaurant Démo », 1 caméra (avec sa clé secrète, affichée UNE seule fois)
 * et 6 tables T1 à T6, toutes libres.
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";

import postgres from "postgres";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL manquante : complétez apps/web/.env.local.");

const RESTAURANT_NAME = "Restaurant Démo";
const CAMERA_NAME = "Caméra salle";
const TABLES = [
  { label: "T1", seats: 2 },
  { label: "T2", seats: 2 },
  { label: "T3", seats: 4 },
  { label: "T4", seats: 4 },
  { label: "T5", seats: 4 },
  { label: "T6", seats: 6 },
];

const rotateKey = process.argv.includes("--rotate-key");
const sql = postgres(databaseUrl, { max: 1 });

function newCameraKey() {
  const key = `vk_${randomBytes(32).toString("base64url")}`;
  return { key, hash: createHash("sha256").update(key).digest("hex") };
}

try {
  const result = await sql.begin(async (tx) => {
    let [restaurant] = await tx<
      { id: string }[]
    >`select id from restaurants where name = ${RESTAURANT_NAME} limit 1`;
    if (!restaurant) {
      [restaurant] = await tx<
        { id: string }[]
      >`insert into restaurants (name) values (${RESTAURANT_NAME}) returning id`;
    }
    const restaurantId = restaurant!.id;

    let cameraKey: string | null = null;
    let [camera] = await tx<{ id: string }[]>`
      select id from cameras where restaurant_id = ${restaurantId} and name = ${CAMERA_NAME} limit 1`;
    if (!camera) {
      const { key, hash } = newCameraKey();
      cameraKey = key;
      [camera] = await tx<{ id: string }[]>`
        insert into cameras (restaurant_id, name, api_key_hash) values (${restaurantId}, ${CAMERA_NAME}, ${hash})
        returning id`;
    } else if (rotateKey) {
      const { key, hash } = newCameraKey();
      cameraKey = key;
      await tx`update cameras set api_key_hash = ${hash} where id = ${camera.id}`;
    }

    for (const table of TABLES) {
      const [row] = await tx<{ id: string }[]>`
        insert into dining_tables (restaurant_id, label, seats) values (${restaurantId}, ${table.label}, ${table.seats})
        on conflict (restaurant_id, label) do update set seats = excluded.seats
        returning id`;
      await tx`
        insert into table_status (table_id, restaurant_id) values (${row!.id}, ${restaurantId})
        on conflict (table_id) do nothing`;
    }

    return { restaurantId, cameraId: camera!.id, cameraKey };
  });

  console.log(
    `\n✅ ${RESTAURANT_NAME} prêt (${TABLES.length} tables : ${TABLES.map((t) => t.label).join(", ")})`,
  );
  console.log(`   restaurant_id : ${result.restaurantId}`);
  console.log(`   camera_id     : ${result.cameraId}`);
  if (result.cameraKey) {
    console.log("\n🔑 Clé secrète de la caméra (affichée une seule fois, à copier dans apps/vision/.env) :");
    console.log(`   VISION_CAMERA_KEY=${result.cameraKey}`);
  } else {
    console.log("\n🔑 La caméra existe déjà : relancez avec --rotate-key pour générer une nouvelle clé.");
  }
  console.log("\nÉtape suivante : pnpm db:attach-user <votre-email>\n");
} finally {
  await sql.end();
}
