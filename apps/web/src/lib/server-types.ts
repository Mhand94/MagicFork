/** Serveurs et carrés de tables : types et constantes partagés serveur / navigateur. */

export type Server = { id: string; name: string; color: string };

/** Couleurs proposées pour les carrés, dans l'ordre d'attribution aux nouveaux serveurs. */
export const SERVER_COLORS = [
  "#e6b93a",
  "#5aa9e6",
  "#e07a5f",
  "#4cc46a",
  "#9b8cf0",
  "#d97aa6",
  "#4fc3c0",
  "#c9a27a",
] as const;

export const SERVER_NAME_MAX = 40;
