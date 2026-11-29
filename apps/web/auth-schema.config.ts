/**
 * Configuration utilisée UNIQUEMENT par la CLI Better Auth pour générer src/db/auth-schema.ts
 * (la CLI ne peut pas charger src/lib/auth.ts, qui importe `server-only`).
 *
 * Reportez ici toute option de src/lib/auth.ts qui modifie le schéma
 * (plugins, rateLimit.storage, user.additionalFields…), puis lancez : pnpm auth:generate
 */
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";

export const auth = betterAuth({
  emailAndPassword: { enabled: true },
  rateLimit: { storage: "database" },
  plugins: [nextCookies()],
});
