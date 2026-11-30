import "server-only";

import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { reviews, reviewSources } from "@/db/schema";
import { env } from "@/lib/env";

/**
 * Avis Google du restaurant, lus avec l'API Places (clé GOOGLE_PLACES_API_KEY, établissement
 * GOOGLE_PLACE_ID). Cette API ne renvoie que cinq avis, choisis par Google « par pertinence » :
 * un avis tout neuf n'y figure pas toujours. On surveille donc aussi le nombre total d'avis :
 * s'il augmente, un avis vient d'être publié, même si son texte n'est pas encore visible.
 * L'appelant DOIT avoir vérifié que l'utilisateur est membre du restaurant.
 */

/** Une lecture de Google au plus toutes les 15 minutes (chaque lecture est facturée par Google). */
const SYNC_EVERY_MIN = 15;

export const isReviewsConfigured = () => Boolean(env.GOOGLE_PLACES_API_KEY && env.GOOGLE_PLACE_ID);

const placeSchema = z.object({
  rating: z.number().optional(),
  userRatingCount: z.number().int().optional(),
  reviews: z
    .array(
      z.object({
        name: z.string(),
        rating: z.number().optional(),
        text: z.object({ text: z.string().optional() }).optional(),
        originalText: z.object({ text: z.string().optional() }).optional(),
        authorAttribution: z.object({ displayName: z.string().optional() }).optional(),
        publishTime: z.string().optional(),
      }),
    )
    .optional(),
});

/**
 * Relit les avis sur Google si la dernière lecture date de plus de 15 minutes, et enregistre les
 * nouveaux. Ne lève jamais d'erreur : un souci chez Google ne doit pas casser le tableau de bord.
 */
export async function syncGoogleReviews(restaurantId: string): Promise<void> {
  if (!isReviewsConfigured()) return;
  try {
    const [previous] = await db
      .select({ count: reviewSources.count })
      .from(reviewSources)
      .where(eq(reviewSources.restaurantId, restaurantId))
      .limit(1);

    // On réserve le créneau d'abord : deux écrans ouverts ne déclenchent qu'une seule lecture.
    const claimed = await db
      .insert(reviewSources)
      .values({ restaurantId, syncedAt: new Date() })
      .onConflictDoUpdate({
        target: reviewSources.restaurantId,
        set: { syncedAt: new Date() },
        setWhere: sql`${reviewSources.syncedAt} < now() - make_interval(mins => ${SYNC_EVERY_MIN})`,
      })
      .returning({ restaurantId: reviewSources.restaurantId });
    if (claimed.length === 0) return;

    const response = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(env.GOOGLE_PLACE_ID ?? "")}?languageCode=fr`,
      {
        headers: {
          "X-Goog-Api-Key": env.GOOGLE_PLACES_API_KEY ?? "",
          "X-Goog-FieldMask": "rating,userRatingCount,reviews",
        },
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
      },
    );
    if (!response.ok) {
      console.error(`[avis] Google a répondu ${response.status} : vérifiez la clé et l'identifiant du lieu.`);
      return;
    }
    const place = placeSchema.parse(await response.json());
    const firstSync = !previous;

    const rows = (place.reviews ?? []).map((review) => {
      const publishedAt = review.publishTime ? new Date(review.publishTime) : null;
      return {
        restaurantId,
        source: "google",
        externalId: review.name,
        author: review.authorAttribution?.displayName ?? null,
        rating: review.rating ? Math.round(review.rating) : null,
        body: (review.originalText?.text ?? review.text?.text ?? "").trim() || null,
        publishedAt,
        // À la toute première lecture, les avis existants ne sont pas des nouveautés : ils sont
        // datés de leur publication, pour ne pas faire sonner cinq notifications d'un coup.
        ...(firstSync ? { createdAt: publishedAt ?? new Date(0) } : {}),
      };
    });
    const added =
      rows.length > 0
        ? await db.insert(reviews).values(rows).onConflictDoNothing().returning({ id: reviews.id })
        : [];

    // Le compteur a monté sans qu'un nouvel avis figure parmi les cinq : on le signale quand même.
    const count = place.userRatingCount ?? null;
    if (
      !firstSync &&
      added.length === 0 &&
      count !== null &&
      previous.count !== null &&
      count > previous.count
    ) {
      await db
        .insert(reviews)
        .values({ restaurantId, source: "google", externalId: `count:${count}` })
        .onConflictDoNothing();
    }

    await db
      .update(reviewSources)
      .set({ rating: place.rating ?? null, count })
      .where(eq(reviewSources.restaurantId, restaurantId));
  } catch (error) {
    console.error("[avis] Lecture des avis Google impossible :", error);
  }
}

export type Review = {
  id: string;
  author: string | null;
  rating: number | null;
  body: string | null;
  publishedAt: string | null;
};

export type ReviewSummary = {
  configured: boolean;
  rating: number | null;
  count: number | null;
  syncedAt: string | null;
  latest: Review[];
};

/** Note moyenne, nombre d'avis et derniers avis connus (ceux dont Google a donné le texte). */
export async function getReviewSummary(restaurantId: string): Promise<ReviewSummary> {
  const [[source], latest] = await Promise.all([
    db.select().from(reviewSources).where(eq(reviewSources.restaurantId, restaurantId)).limit(1),
    db
      .select({
        id: reviews.id,
        author: reviews.author,
        rating: reviews.rating,
        body: reviews.body,
        publishedAt: reviews.publishedAt,
      })
      .from(reviews)
      .where(sql`${reviews.restaurantId} = ${restaurantId} and ${reviews.rating} is not null`)
      .orderBy(desc(sql`coalesce(${reviews.publishedAt}, ${reviews.createdAt})`))
      .limit(5),
  ]);
  return {
    configured: isReviewsConfigured(),
    rating: source?.rating ?? null,
    count: source?.count ?? null,
    syncedAt: source?.syncedAt.toISOString() ?? null,
    latest: latest.map((review) => ({ ...review, publishedAt: review.publishedAt?.toISOString() ?? null })),
  };
}
