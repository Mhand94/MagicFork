// Point d'entrée unique du schéma Drizzle (lu par drizzle-kit et par l'adaptateur Better Auth).
// Tables d'authentification générées par la CLI Better Auth : ne pas modifier à la main,
// régénérer avec `pnpm --filter web auth:generate` (voir README).
export * from "./auth-schema";
// Module « Vision des tables ».
export * from "./salle-schema";
// Module « Réservations et agent téléphonique ».
export * from "./reservation-schema";
// Module « Avis » (avis Google recopiés pour les notifications et les rapports).
export * from "./review-schema";
