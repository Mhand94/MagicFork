import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { subscribeToRestaurant } from "@/lib/realtime";
import { isRestaurantMember } from "@/lib/salle";

/**
 * Flux temps réel du plan de salle (Server-Sent Events).
 * Réservé aux membres du restaurant ; la session est revérifiée périodiquement
 * pour couper le flux après une déconnexion ou une révocation.
 */

const KEEP_ALIVE_MS = 25_000;
const SESSION_RECHECK_MS = 5 * 60_000;

export async function GET(request: Request) {
  const restaurantId = z.uuid().safeParse(new URL(request.url).searchParams.get("restaurant"));
  if (!restaurantId.success) {
    return NextResponse.json({ error: "Restaurant invalide." }, { status: 400 });
  }

  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }
  if (!(await isRestaurantMember(session.user.id, restaurantId.data))) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (chunk: string) => {
        if (!closed) controller.enqueue(encoder.encode(chunk));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        cleanup();
        try {
          controller.close();
        } catch {
          // déjà fermé
        }
      };

      const unsubscribe = await subscribeToRestaurant(restaurantId.data, (message) => {
        send(`event: ${message.kind}\ndata: ${JSON.stringify(message.data)}\n\n`);
      });

      const keepAlive = setInterval(() => send(": ping\n\n"), KEEP_ALIVE_MS);
      const sessionCheck = setInterval(async () => {
        const current = await auth.api.getSession({ headers: requestHeaders }).catch(() => null);
        if (!current || !(await isRestaurantMember(current.user.id, restaurantId.data))) {
          send("event: unauthorized\ndata: {}\n\n");
          close();
        }
      }, SESSION_RECHECK_MS);

      cleanup = () => {
        unsubscribe();
        clearInterval(keepAlive);
        clearInterval(sessionCheck);
      };

      request.signal.addEventListener("abort", close);
      send("retry: 3000\nevent: ready\ndata: {}\n\n");
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
