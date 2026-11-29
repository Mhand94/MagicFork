import { existsSync } from "node:fs";

import { defineConfig } from "drizzle-kit";

// Charge .env.local (fonction native de Node.js, sans dépendance supplémentaire).
if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL manquante : complétez apps/web/.env.local.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: databaseUrl },
  strict: true,
  verbose: true,
});
