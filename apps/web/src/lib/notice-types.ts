/** Notifications du tableau de bord : types partagés serveur / navigateur. */

export type NoticeKind = "call" | "reservation" | "review";

export type Notice = {
  /** Stable d'une lecture à l'autre : un appel en cours garde le même identifiant une fois terminé. */
  id: string;
  kind: NoticeKind;
  /** L'événement est en train de se produire (appel en cours). */
  live: boolean;
  title: string;
  body: string;
  /** Où aller pour en savoir plus. */
  href: string;
  /** Date ISO de l'événement. */
  at: string;
};

export type NoticesFeed = {
  /** À renvoyer au prochain appel : seules les nouveautés postérieures seront annoncées. */
  cursor: string;
  notices: Notice[];
};

/** Événement du navigateur par lequel la cloche de la barre du haut ouvre le volet. */
export const NOTICES_TOGGLE_EVENT = "magicfork:notices";

/** Clé du navigateur où se garde le réglage du son (un seul réglage pour tout le tableau de bord). */
export const NOTICES_SOUND_KEY = "magicfork:notices-sound";

/**
 * Fusionne une lecture du serveur avec ce qui est déjà affiché. Un appel garde sa ligne quand il se
 * termine (même identifiant) ; un appel « en cours » que le serveur ne renvoie plus est considéré
 * comme terminé. Les appels en cours passent devant, puis le plus récent d'abord.
 */
export function mergeNotices(previous: Notice[], incoming: Notice[], max = 20): Notice[] {
  const liveIds = new Set(incoming.filter((notice) => notice.live).map((notice) => notice.id));
  const byId = new Map(incoming.map((notice) => [notice.id, notice]));
  const kept = previous.map((notice) => {
    const fresh = byId.get(notice.id);
    if (fresh) {
      byId.delete(notice.id);
      return fresh;
    }
    return notice.live && !liveIds.has(notice.id)
      ? { ...notice, live: false, title: "Appel terminé" }
      : notice;
  });
  return [...byId.values(), ...kept]
    .sort((a, b) => Number(b.live) - Number(a.live) || b.at.localeCompare(a.at))
    .slice(0, max);
}
