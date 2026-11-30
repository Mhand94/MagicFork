import { endCall } from "@/lib/reservations";
import { readTwilioRequest, reject } from "@/lib/voice-agent/twilio";

const FINAL = new Set(["completed", "busy", "failed", "no-answer", "canceled"]);

/**
 * Webhook Twilio « l'état de l'appel change » : clôt l'appel dans le journal quand la personne
 * raccroche, y compris sans avoir dit au revoir.
 * À renseigner sur le numéro Twilio : {PUBLIC_APP_URL}/api/voice/status (méthode POST).
 */
export async function POST(request: Request) {
  const params = await readTwilioRequest(request);
  if (!params) return reject();
  if (params.CallSid && FINAL.has(params.CallStatus ?? "")) await endCall(params.CallSid);
  return new Response(null, { status: 204 });
}
