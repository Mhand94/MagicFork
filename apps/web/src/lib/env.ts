import { z } from "zod";

/**
 * Variables d'environnement serveur, validées au démarrage (voir src/instrumentation.ts).
 * Aucune de ces variables n'est préfixée NEXT_PUBLIC_ : elles ne sont jamais envoyées au navigateur.
 */
const optionalString = z
  .string()
  .optional()
  .transform((value) => (value ? value : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error: "doit être une URL postgresql://…",
  }),

  BETTER_AUTH_SECRET: z.string({ error: "obligatoire" }).min(32, "doit contenir au moins 32 caractères"),
  BETTER_AUTH_URL: z.url({
    protocol: /^https?$/,
    error: "doit être une URL http(s)://…",
  }),

  SMTP_HOST: z.string({ error: "obligatoire" }).min(1, "obligatoire"),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SMTP_USER: optionalString,
  SMTP_PASSWORD: optionalString,
  EMAIL_FROM: z.string({ error: "obligatoire" }).min(3, "obligatoire"),
});

function parseEnv() {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")} : ${issue.message}`)
      .join("\n");

    throw new Error(
      `Variables d'environnement invalides ou manquantes :\n${details}\n` +
        "Copiez apps/web/.env.example vers apps/web/.env.local et complétez-le.",
    );
  }

  const env = result.data;

  // En production, https est obligatoire, sauf sur la machine locale (next build / next start).
  const { protocol, hostname } = new URL(env.BETTER_AUTH_URL);
  const isLocalhost = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  if (env.NODE_ENV === "production" && protocol !== "https:" && !isLocalhost) {
    throw new Error("BETTER_AUTH_URL doit utiliser https:// en production.");
  }

  return env;
}

export const env = parseEnv();
