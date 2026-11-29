import { NextResponse } from "next/server";

import { authenticateCamera, eventsPayloadSchema, ingestEvents } from "@/lib/vision-ingest";

const MAX_BODY_BYTES = 256 * 1024;

/**
 * Réception des changements d'état des tables envoyés par le service vision.
 * Seule écriture possible sur table_status / table_events : aucun accès depuis le navigateur.
 */
export async function POST(request: Request) {
  const camera = await authenticateCamera(request);
  if (!camera) {
    return NextResponse.json({ error: "Clé de caméra invalide." }, { status: 401 });
  }

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }

  const parsed = eventsPayloadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Requête invalide.", details: parsed.error.issues.slice(0, 5) },
      { status: 400 },
    );
  }
  if (parsed.data.camera_id && parsed.data.camera_id !== camera.id) {
    return NextResponse.json(
      { error: "camera_id ne correspond pas à la clé utilisée (vérifiez zones.json)." },
      { status: 403 },
    );
  }

  try {
    return NextResponse.json(await ingestEvents(camera, parsed.data.events));
  } catch (error) {
    console.error("[vision] Échec de l'enregistrement :", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}
