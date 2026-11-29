import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { auth } from "@/lib/auth";

/**
 * Couche d'accès aux sessions (Data Access Layer).
 * `auth.api.getSession` vérifie le jeton de session en base à chaque appel :
 * c'est la vérification qui fait foi (le proxy ne fait qu'un contrôle optimiste du cookie).
 * `cache` évite de refaire la requête plusieurs fois pendant un même rendu.
 */
export const getCurrentSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});

/** Renvoie l'utilisateur connecté (champs minimaux) ou redirige vers /login. */
export async function requireUser() {
  const session = await getCurrentSession();

  if (!session) {
    redirect("/login");
  }

  return {
    id: session.user.id,
    email: session.user.email,
  };
}
