/** Appel de démonstration : constantes partagées serveur / navigateur. */

/** Les appels de démonstration se reconnaissent à leur identifiant. */
export const DEMO_CALL_PREFIX = "demo_";

export const isDemoCall = (callId: string) => callId.startsWith(DEMO_CALL_PREFIX);

/** Numéro de l'appelant fictif (plage réservée aux œuvres de fiction : il n'appartient à personne). */
export const DEMO_CALLER_PHONE = "+33639980142";
