/**
 * Exécuté une fois au démarrage du serveur Next.js :
 * valide les variables d'environnement pour échouer immédiatement avec un message clair.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./lib/env");
  }
}
