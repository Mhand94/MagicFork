/** Liens entre onglets : fonctions pures, utilisables côté serveur comme dans le navigateur. */

/** Ce qui identifie un client dans le fichier : son numéro, à défaut son nom en minuscules. */
export const clientKeyOf = (phone: string | null, guestName: string) => phone ?? guestName.toLowerCase();

/** Fiche d'un client. */
export const clientHref = (phone: string | null, guestName: string) =>
  `/dashboard/clients/${encodeURIComponent(clientKeyOf(phone, guestName))}`;

/** Le plan de salle, ouvert sur une table. */
export const tableHref = (tableId: string) => `/dashboard?table=${tableId}`;

/** L'onglet Caméra, ouvert sur la caméra qui filme une table (la table y est repérée dans l'image). */
export const cameraHref = (tableId: string) => `/dashboard/salle?table=${tableId}`;

/** Le journal de l'agent vocal, ouvert sur un appel. */
export const callHref = (callId: string) => `/dashboard/agent?appel=${encodeURIComponent(callId)}`;

/** Le formulaire de réservation, prérempli pour un client. */
export const newReservationHref = (guestName: string, phone: string | null) =>
  `/dashboard/reservations?nouvelle=1&nom=${encodeURIComponent(guestName)}${phone ? `&tel=${encodeURIComponent(phone)}` : ""}`;
