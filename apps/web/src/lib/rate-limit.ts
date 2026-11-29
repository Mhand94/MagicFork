import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { headers } from "next/headers";

import { db } from "@/db";
import { rateLimit } from "@/db/schema";

/**
 * Limiteur de requêtes pour les Server Actions.
 *
 * Les appels `auth.api.*` faits côté serveur ne passent pas par le limiteur HTTP de Better Auth :
 * sans ce garde-fou, les formulaires seraient exposés au brute force.
 * Stockage : table `rate_limit` (fenêtre fixe, compteur atomique dans PostgreSQL),
 * avec des clés préfixées « action: » pour ne pas se mélanger avec celles de Better Auth.
 */

type Rule = {
  /** Durée de la fenêtre en secondes. */
  window: number;
  /** Nombre maximal de tentatives dans la fenêtre. */
  max: number;
};

export const rateLimitRules = {
  login: { ip: { window: 15 * 60, max: 30 }, identifier: { window: 15 * 60, max: 10 } },
  signup: { ip: { window: 60 * 60, max: 10 }, identifier: { window: 60 * 60, max: 3 } },
  forgotPassword: { ip: { window: 15 * 60, max: 10 }, identifier: { window: 15 * 60, max: 3 } },
  resetPassword: { ip: { window: 15 * 60, max: 10 }, identifier: { window: 15 * 60, max: 5 } },
} satisfies Record<string, { ip: Rule; identifier: Rule }>;

export type RateLimitedAction = keyof typeof rateLimitRules;

/** Les identifiants (e-mails, jetons) sont hachés : aucune donnée personnelle en clair en base. */
function hash(value: string) {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

async function getClientIp() {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || requestHeaders.get("x-real-ip") || "unknown";
}

async function consume(key: string, rule: Rule) {
  const now = Date.now();
  const windowStart = now - rule.window * 1000;

  const [row] = await db
    .insert(rateLimit)
    .values({ id: randomUUID(), key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${rateLimit.lastRequest} < ${windowStart} then 1 else ${rateLimit.count} + 1 end`,
        lastRequest: sql`case when ${rateLimit.lastRequest} < ${windowStart} then ${now}::bigint else ${rateLimit.lastRequest} end`,
      },
    })
    .returning({ count: rateLimit.count });

  return (row?.count ?? Number.POSITIVE_INFINITY) <= rule.max;
}

/**
 * Renvoie `true` si l'action est autorisée, `false` si la limite est atteinte
 * (par adresse IP ou par identifiant, comme l'e-mail visé).
 */
export async function checkRateLimit(action: RateLimitedAction, identifier: string) {
  const rules = rateLimitRules[action];
  const ip = await getClientIp();

  const [ipAllowed, identifierAllowed] = await Promise.all([
    consume(`action:${action}:ip:${hash(ip)}`, rules.ip),
    consume(`action:${action}:id:${hash(identifier.toLowerCase())}`, rules.identifier),
  ]);

  return ipAllowed && identifierAllowed;
}
