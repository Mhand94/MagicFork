import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signature des requêtes Twilio (en-tête X-Twilio-Signature).
 *
 * Twilio signe chaque webhook : HMAC-SHA1, avec le jeton d'authentification du compte, de l'URL
 * appelée suivie de chaque paramètre du formulaire (nom puis valeur, triés par nom), le tout encodé
 * en base64. Sans cette vérification, quiconque connaît l'URL pourrait piloter l'agent.
 * Module pur : il se teste seul (twilio-signature.test.ts).
 */
export function twilioSignature(authToken: string, url: string, params: Record<string, string>) {
  const data =
    url +
    Object.keys(params)
      .sort()
      .map((key) => key + params[key])
      .join("");
  return createHmac("sha1", authToken).update(Buffer.from(data, "utf-8")).digest("base64");
}

export function isValidTwilioSignature(
  authToken: string,
  signature: string | null,
  url: string,
  params: Record<string, string>,
) {
  if (!signature) return false;
  const expected = Buffer.from(twilioSignature(authToken, url, params));
  const received = Buffer.from(signature);
  // Comparaison en temps constant : la durée ne révèle pas combien de caractères sont justes.
  return expected.length === received.length && timingSafeEqual(expected, received);
}
