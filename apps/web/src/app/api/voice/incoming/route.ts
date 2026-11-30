import { getRestaurantByPhone } from "@/lib/reservations";
import { openCall } from "@/lib/voice-agent/call";
import { isFlooding, readTwilioRequest, reject, sayAndHangUp, sayAndListen } from "@/lib/voice-agent/twilio";

/**
 * Webhook Twilio « un appel arrive » : l'agent décroche et dit sa phrase d'accueil.
 * À renseigner sur le numéro Twilio : {PUBLIC_APP_URL}/api/voice/incoming (méthode POST).
 */
export async function POST(request: Request) {
  const params = await readTwilioRequest(request);
  if (!params) return reject();

  const callSid = params.CallSid;
  const called = params.To ?? "";
  // Un numéro masqué arrive sous une forme non numérique (« anonymous », « +266696687 »…).
  const callerPhone = /^\+?\d{6,15}$/.test(params.From ?? "") ? (params.From ?? null) : null;
  if (!callSid) return reject();

  if (isFlooding(callerPhone)) {
    return sayAndHangUp(
      "Vous avez appelé plusieurs fois en quelques minutes. Merci de rappeler un peu plus tard. Au revoir.",
    );
  }

  const restaurant = await getRestaurantByPhone(called);
  if (!restaurant) {
    console.error(`[agent vocal] Aucun restaurant pour le numéro appelé ${called}.`);
    return sayAndHangUp("Cette ligne n'est pas encore configurée. Au revoir.");
  }

  const call = await openCall({ restaurant, channel: "phone", callId: callSid, callerPhone });
  const greeting = call.transcript[0]?.text ?? "Bonjour, que puis-je faire pour vous ?";
  return sayAndListen(greeting, "/api/voice/respond");
}
