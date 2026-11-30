/**
 * Crée (ou réinitialise) un compte de DÉVELOPPEMENT déjà confirmé, propriétaire du « Restaurant Démo ».
 * Usage : pnpm db:create-admin [email] [mot-de-passe]
 *         défauts : admin@admin.test / adminadmin
 *
 * Refuse de s'exécuter hors base locale : ne jamais utiliser ces identifiants en production.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";

import { hashPassword } from "better-auth/crypto";
import postgres from "postgres";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL manquante : complétez apps/web/.env.local.");

const host = new URL(databaseUrl).hostname;
if (process.env.NODE_ENV === "production" || !["127.0.0.1", "localhost", "::1"].includes(host)) {
  console.error("❌ Script réservé au développement sur une base locale.");
  process.exit(1);
}

const [rawEmail = "admin@admin.test", password = "adminadmin"] = process.argv
  .slice(2)
  .filter((arg) => arg !== "--");
const email = rawEmail.trim().toLowerCase();
if (password.length < 8) {
  console.error("❌ Le mot de passe doit contenir au moins 8 caractères (règle de l'application).");
  process.exit(1);
}

const sql = postgres(databaseUrl, { max: 1 });

try {
  const passwordHash = await hashPassword(password);

  await sql.begin(async (tx) => {
    let [user] = await tx<{ id: string }[]>`select id from "user" where email = ${email}`;
    if (!user) {
      const id = randomBytes(24).toString("base64url");
      [user] = await tx<{ id: string }[]>`
        insert into "user" (id, name, email, email_verified) values (${id}, 'Admin', ${email}, true)
        returning id`;
    } else {
      await tx`update "user" set email_verified = true, updated_at = now() where id = ${user.id}`;
    }
    const userId = user!.id;

    const [account] = await tx<{ id: string }[]>`
      select id from account where user_id = ${userId} and provider_id = 'credential'`;
    if (account) {
      await tx`update account set password = ${passwordHash}, updated_at = now() where id = ${account.id}`;
    } else {
      await tx`
        insert into account (id, account_id, provider_id, user_id, password, updated_at)
        values (${randomBytes(24).toString("base64url")}, ${userId}, 'credential', ${userId}, ${passwordHash}, now())`;
    }

    const [restaurant] = await tx<{ id: string }[]>`
      select id from restaurants where name = 'Restaurant Démo' limit 1`;
    if (restaurant) {
      await tx`
        insert into restaurant_members (restaurant_id, user_id, role) values (${restaurant.id}, ${userId}, 'owner')
        on conflict (restaurant_id, user_id) do update set role = 'owner'`;
    }
  });

  console.log(
    `✅ Compte de développement prêt : ${email} (adresse confirmée, propriétaire du Restaurant Démo)`,
  );
} finally {
  await sql.end();
}
