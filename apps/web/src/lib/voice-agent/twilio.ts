import "server-only";

import { env } from "@/lib/env";

import { isValidTwilioSignature } from "./twilio-signature";

/**
 * Côté téléphonie : vérification des requêtes Twilio et réponses TwiML (le XML par lequel on dit à
 * Twilio quoi faire : parler, écouter, transférer, raccrocher).
 */

const LOCALE = "fr-FR";
/** Voix de synthèse par défaut (voix neuronale française de Twilio) ; TWILIO_VOICE permet d'en changer. */
const DEFAULT_VOICE = "Polly.Lea-Neural";

/* ------------------------------------------------------------------ authentification */

/**
 * Lit le formulaire envoyé par Twilio et vérifie sa signature. Renvoie null si la requête ne vient
 * pas de Twilio.
 *
 * Sans TWILIO_AUTH_TOKEN, la vérification est impossible : on n'accepte alors les requêtes qu'en
 * développement, pour pouvoir essayer les webhooks à la main.
 */
export async function readTwilioRequest(request: Request): Promise<Record<string, string> | null> {
  const form = await request.formData().catch(() => null);
  if (!form) return null;
  const params: Record<string, string> = {};
  form.forEach((value, key) => {
    if (typeof value === "string") params[key] = value;
  });

  if (!env.TWILIO_AUTH_TOKEN) return env.NODE_ENV === "development" ? params : null;

  // Twilio signe l'URL publique qu'il a appelée, pas l'adresse interne du serveur.
  const requested = new URL(request.url);
  const url = `${env.PUBLIC_APP_URL ?? requested.origin}${requested.pathname}${requested.search}`;
  const signature = request.headers.get("x-twilio-signature");
  return isValidTwilioSignature(env.TWILIO_AUTH_TOKEN, signature, url, params) ? params : null;
}

export const isTelephonyConfigured = () => Boolean(env.TWILIO_AUTH_TOKEN && env.PUBLIC_APP_URL);

/* ------------------------------------------------------------------ garde anti-rafale */

const WINDOW_MS = 10 * 60_000;
const MAX_CALLS = 8;
const recentCalls = new Map<string, number[]>();

/** Un même numéro qui appelle en rafale (robot, canular) est éconduit sans solliciter le modèle. */
export function isFlooding(callerPhone: string | null, now = Date.now()) {
  if (!callerPhone) return false;
  const recent = (recentCalls.get(callerPhone) ?? []).filter((at) => now - at < WINDOW_MS);
  recent.push(now);
  recentCalls.set(callerPhone, recent);
  if (recentCalls.size > 5_000) recentCalls.clear();
  return recent.length > MAX_CALLS;
}

/* ------------------------------------------------------------------ TwiML */

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const say = (text: string) =>
  `<Say voice="${escapeXml(env.TWILIO_VOICE ?? DEFAULT_VOICE)}" language="${LOCALE}">${escapeXml(text)}</Say>`;

function twiml(inner: string) {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`, {
    headers: { "Content-Type": "text/xml; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/**
 * Dit une phrase puis écoute la réponse, envoyée à `action`. La phrase est dans le <Gather> : la
 * personne peut couper la parole à l'agent. Un silence est lui aussi envoyé à `action`.
 */
export function sayAndListen(text: string, action: string) {
  return twiml(
    `<Gather input="speech" language="${LOCALE}" speechTimeout="auto" timeout="6" actionOnEmptyResult="true" action="${escapeXml(action)}" method="POST">${say(text)}</Gather>`,
  );
}

export function sayAndHangUp(text: string) {
  return twiml(`${say(text)}<Hangup/>`);
}

const TAKEOVER_SENTENCE = "Un instant, je vous passe un membre de l'équipe.";

/** TwiML de transfert : une phrase, puis l'appel sonne chez l'équipe ; sans réponse, on le dit et on raccroche. */
function transferTwiml(text: string, staffPhone: string) {
  return (
    `${say(text)}<Dial timeout="25">${escapeXml(staffPhone)}</Dial>` +
    say("L'équipe n'est pas disponible pour le moment. Merci de rappeler un peu plus tard. Au revoir.")
  );
}

export function sayAndTransfer(text: string, staffPhone: string) {
  return twiml(transferTwiml(text, staffPhone));
}

/** Transfert demandé depuis le tableau de bord : même enchaînement, avec la phrase de reprise. */
export function takeOver(staffPhone: string) {
  return { said: TAKEOVER_SENTENCE, response: sayAndTransfer(TAKEOVER_SENTENCE, staffPhone) };
}

/**
 * Transfère tout de suite un appel en cours, sans attendre que la personne ait fini sa phrase, en
 * demandant à Twilio de remplacer ce que l'appel est en train de faire.
 * Nécessite TWILIO_ACCOUNT_SID et TWILIO_AUTH_TOKEN ; renvoie false si ce n'est pas possible
 * (l'agent passera alors la main au tour de parole suivant).
 */
export async function redirectLiveCall(callSid: string, staffPhone: string): Promise<boolean> {
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN) return false;
  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(env.TWILIO_ACCOUNT_SID)}/Calls/${encodeURIComponent(callSid)}.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          Twiml: `<?xml version="1.0" encoding="UTF-8"?><Response>${transferTwiml(TAKEOVER_SENTENCE, staffPhone)}</Response>`,
        }),
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!response.ok)
      console.error(`[agent vocal] Transfert immédiat refusé par Twilio (${response.status}).`);
    return response.ok;
  } catch (error) {
    console.error("[agent vocal] Transfert immédiat impossible :", error);
    return false;
  }
}

export function reject() {
  return new Response("Requête refusée.", { status: 403 });
}
