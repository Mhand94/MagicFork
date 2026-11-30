import { NextResponse } from "next/server";

import { authenticateCamera, heartbeatSchema, recordHeartbeat } from "@/lib/vision-ingest";

/** Signal « caméra en ligne » envoyé toutes les 30 s par le service vision. */
export async function POST(request: Request) {
  const camera = await authenticateCamera(request);
  if (!camera) {
    return NextResponse.json({ error: "Clé de caméra invalide." }, { status: 401 });
  }

  const parsed = heartbeatSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (parsed.data.camera_id && parsed.data.camera_id !== camera.id) {
    return NextResponse.json(
      { error: "camera_id ne correspond pas à la clé utilisée (vérifiez zones.json)." },
      { status: 403 },
    );
  }

  return NextResponse.json(await recordHeartbeat(camera, parsed.data.layout));
}
