/**
 * « 06 12 34 56 78 » ou « +33 6 12 34 56 78 » → « +33612345678 ».
 * Renvoie null si le champ est vide, undefined si le numéro n'est pas reconnu.
 */
export function toE164(value: string): string | null | undefined {
  const compact = value.replace(/[\s.\-()]/g, "");
  if (compact === "") return null;
  const international = /^0\d{9}$/.test(compact)
    ? `+33${compact.slice(1)}`
    : compact.startsWith("00")
      ? `+${compact.slice(2)}`
      : compact;
  return /^\+[1-9]\d{6,14}$/.test(international) ? international : undefined;
}
