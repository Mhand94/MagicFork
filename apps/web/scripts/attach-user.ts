/**
 * Rattache un compte utilisateur existant au restaurant de démonstration (rôle « owner »).
 * Usage : pnpm db:attach-user vous@exemple.fr ["Nom du restaurant"]
 */
import { existsSync } from "node:fs";

import postgres from "postgres";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL manquante : complétez apps/web/.env.local.");

const [email, restaurantName = "Restaurant Démo"] = process.argv.slice(2).filter((arg) => arg !== "--");
if (!email) {
  console.error('Usage : pnpm db:attach-user <email> ["Nom du restaurant"]');
  process.exit(1);
}

const sql = postgres(databaseUrl, { max: 1 });

try {
  const [user] = await sql<
    { id: string }[]
  >`select id from "user" where email = ${email.trim().toLowerCase()}`;
  if (!user) {
    console.error(`❌ Aucun compte avec l'adresse ${email}. Créez-le d'abord sur /signup.`);
    process.exitCode = 1;
  } else {
    const [restaurant] = await sql<
      { id: string }[]
    >`select id from restaurants where name = ${restaurantName} limit 1`;
    if (!restaurant) {
      console.error(`❌ Restaurant « ${restaurantName} » introuvable. Lancez d'abord : pnpm db:seed`);
      process.exitCode = 1;
    } else {
      await sql`
        insert into restaurant_members (restaurant_id, user_id, role) values (${restaurant.id}, ${user.id}, 'owner')
        on conflict (restaurant_id, user_id) do update set role = 'owner'`;
      console.log(`✅ ${email} est maintenant propriétaire de « ${restaurantName} ».`);
    }
  }
} finally {
  await sql.end();
}
