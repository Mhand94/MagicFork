import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { getSalleSnapshot, isRestaurantMember } from "@/lib/salle";

/** État complet du plan de salle : utilisé après une reconnexion du flux temps réel. */
export async function GET(request: Request) {
  const restaurantId = z.uuid().safeParse(new URL(request.url).searchParams.get("restaurant"));
  if (!restaurantId.success) {
    return NextResponse.json({ error: "Restaurant invalide." }, { status: 400 });
  }

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }
  if (!(await isRestaurantMember(session.user.id, restaurantId.data))) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  return NextResponse.json(await getSalleSnapshot(restaurantId.data), {
    headers: { "Cache-Control": "no-store" },
  });
}
