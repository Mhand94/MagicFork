"use server";

import { z } from "zod";

import { saveRestaurantSettings } from "@/lib/reservations";
import { getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const settings = z.object({
  name: z.string().trim().min(1).max(80),
  openingHours: z
    .array(
      z.object({
        days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
        open: time,
        close: time,
      }),
    )
    .min(1)
    .max(6),
  reservationDurationMin: z.number().int().min(15).max(600),
  maxPartySize: z.number().int().min(1).max(100),
  address: z.string().trim().max(200),
  info: z.string().trim().max(1000),
});

/**
 * Enregistre le nom du restaurant, ses services et ses règles de réservation. L'agent vocal et le
 * formulaire de réservation les appliquent dès la demande suivante.
 * La session et l'appartenance au restaurant sont revérifiées ; le restaurant ne vient jamais de la requête.
 */
export async function saveRestaurantSettingsAction(
  raw: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);
  if (!restaurant) return { ok: false, error: "Aucun restaurant rattaché à votre compte." };

  const parsed = settings.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        "Vérifiez le nom, les jours et les heures de chaque service, la durée et le nombre de personnes.",
    };
  }
  const late = parsed.data.openingHours.find((service) => service.close <= service.open);
  if (late) {
    return { ok: false, error: `Un service finit avant de commencer (${late.open} – ${late.close}).` };
  }

  const { address, info, ...rest } = parsed.data;
  await saveRestaurantSettings(restaurant.id, {
    ...rest,
    openingHours: rest.openingHours.map((service) => ({
      ...service,
      days: [...new Set(service.days)].sort((a, b) => a - b),
    })),
    address: address || null,
    info: info || null,
  });
  return { ok: true };
}
