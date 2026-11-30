import { getRestaurantByPhone, markTransferred } from "@/lib/reservations";
import { answerCaller, getCall, openCall } from "@/lib/voice-agent/call";
import {
  readTwilioRequest,
  reject,
  sayAndHangUp,
  sayAndListen,
  sayAndTransfer,
  takeOver,
} from "@/lib/voice-agent/twilio";

/** Twilio abandonne un webhook au bout de 15 secondes ; l'agent se limite lui-même à 13. */
export const maxDuration = 20;

const MAX_SILENCES = 2;

/**
 * Webhook Twilio « la personne a fini de parler » : l'agent répond.
 * Twilio envoie ici ce qu'il a entendu (SpeechResult), ou rien si la personne est restée muette.
 */
export async function POST(request: Request) {
  const params = await readTwilioRequest(request);
  if (!params) return reject();

  const callSid = params.CallSid;
  if (!callSid) return reject();
  const restaurant = await getRestaurantByPhone(params.To ?? "");
  if (!restaurant) return sayAndHangUp("Cette ligne n'est pas encore configurée. Au revoir.");

  // Un membre de l'équipe a demandé à reprendre l'appel : l'agent passe la main sans répondre.
  const live = await getCall(restaurant.id, callSid);
  if (live?.takeoverRequestedAt && !live.endedAt && restaurant.settings.staffPhone) {
    const handover = takeOver(restaurant.settings.staffPhone);
    await markTransferred(restaurant.id, callSid, handover.said);
    return handover.response;
  }

  const speech = (params.SpeechResult ?? "").trim();
  const silences = Number(new URL(request.url).searchParams.get("silences") ?? 0);

  // Silence : on relance une fois ou deux, puis on libère la ligne.
  if (!speech) {
    if (silences >= MAX_SILENCES)
      return sayAndHangUp("Je ne vous entends plus. N'hésitez pas à rappeler. Au revoir.");
    return sayAndListen(
      silences === 0
        ? "Je ne vous ai pas entendu. Que puis-je faire pour vous ?"
        : "Êtes-vous toujours en ligne ?",
      `/api/voice/respond?silences=${silences + 1}`,
    );
  }

  const callerPhone = /^\+?\d{6,15}$/.test(params.From ?? "") ? (params.From ?? null) : null;
  // L'appel est normalement déjà ouvert ; il est recréé si le serveur a redémarré entre-temps.
  const call = live ?? (await openCall({ restaurant, channel: "phone", callId: callSid, callerPhone }));

  try {
    const turn = await answerCaller({ restaurant, call, callerSaid: speech });
    if (turn.transfer && restaurant.settings.staffPhone) {
      return sayAndTransfer(turn.reply, restaurant.settings.staffPhone);
    }
    // L'agent ne peut pas répondre (clé absente, API indisponible) : l'appelant n'a pas à entendre un
    // message technique. On lui passe l'équipe si c'est possible, sinon on s'excuse.
    if (turn.failed) {
      console.error(`[agent vocal] Agent indisponible pendant l'appel ${callSid} : ${turn.failed}.`);
      return restaurant.settings.staffPhone
        ? sayAndTransfer("Un instant, je vous passe un membre de l'équipe.", restaurant.settings.staffPhone)
        : sayAndHangUp(
            "Notre assistant n'est pas disponible pour le moment. Merci de rappeler un peu plus tard. Au revoir.",
          );
    }
    if (turn.ended) return sayAndHangUp(turn.reply);
    return sayAndListen(turn.reply, "/api/voice/respond");
  } catch (error) {
    console.error("[agent vocal] Tour de parole en échec :", error);
    return sayAndHangUp(
      "Je suis désolé, un incident technique m'empêche de continuer. Merci de rappeler. Au revoir.",
    );
  }
}
