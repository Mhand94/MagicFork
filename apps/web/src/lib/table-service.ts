import { z } from "zod";

import { SERVICE_STEPS, type TableService } from "@/lib/salle-types";

/** Informations de service d'une table (saisies par l'équipe) : validation partagée serveur / temps réel. */
export const tableServiceSchema = z.object({
  // Une étape qui n'existe plus (anciennes données) est ignorée plutôt que de faire échouer la lecture.
  step: z.enum(SERVICE_STEPS).optional().catch(undefined),
  guest: z.string().trim().max(80).optional(),
  server: z.string().trim().max(80).optional(),
  spend: z.number().min(0).max(100_000).optional(),
  reservedAt: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
  note: z.string().trim().max(500).optional(),
});

/** Retire les champs vides ; renvoie null s'il ne reste rien à enregistrer. */
export function cleanService(service: TableService): TableService | null {
  const entries = Object.entries(service).filter(
    ([, value]) => value !== undefined && value !== "" && !(typeof value === "number" && Number.isNaN(value)),
  );
  return entries.length > 0 ? (Object.fromEntries(entries) as TableService) : null;
}
