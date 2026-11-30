"use server";

import type { NoticesFeed } from "@/lib/notice-types";
import { getNotices } from "@/lib/notices";
import { syncGoogleReviews } from "@/lib/reviews";
import { getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";

/**
 * Notifications du restaurant de l'utilisateur, relues toutes les quelques secondes par le volet de
 * droite. La session et l'appartenance au restaurant sont revérifiées ; le restaurant ne vient jamais
 * de la requête. Au passage, les avis Google sont relus (au plus une fois toutes les 15 minutes).
 */
export async function noticesAction(since: string | null): Promise<NoticesFeed> {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);
  if (!restaurant) return { cursor: new Date().toISOString(), notices: [] };

  const parsed = typeof since === "string" ? new Date(since) : null;
  const from = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;

  await syncGoogleReviews(restaurant.id);
  return getNotices(restaurant.id, from);
}
