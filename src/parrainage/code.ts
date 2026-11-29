/**
 * La forme d'un code de parrainage, miroir de `backend/apps/partners/codes.py`.
 *
 * ⚠ LA RÉFÉRENCE EST LE SERVEUR : `code.test.ts` lit `codes.py` et compare
 * l'alphabet, les bornes et les correspondances. Le terminal n'en fait qu'une
 * chose : montrer la saisie telle que le serveur la lira.
 */
export const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const TAILLE_GENEREE = 6;
export const TAILLE_MIN = 4;
export const TAILLE_MAX = 12;

/** Les confusions ramenées à une seule forme dans la clé. */
export const CORRESPONDANCES: Record<string, string> = { O: "0", I: "1", L: "1" };

/** Majuscules, séparateurs (espaces, tirets, points, soulignés) retirés. */
export function affichage(saisie: string): string {
  return (saisie ?? "").trim().replace(/[\s\-_.]+/g, "").toUpperCase();
}

/** La clé de comparaison : deux codes qu'on confond à l'oreille ont la même. */
export function cle(saisie: string): string {
  return [...affichage(saisie)].map((c) => CORRESPONDANCES[c] ?? c).join("");
}

/**
 * La saisie normalisée à chaque frappe : majuscules, séparateurs retirés,
 * bornée à `TAILLE_MAX` APRÈS le nettoyage (un code collé avec des espaces n'est
 * pas coupé avant d'avoir été nettoyé). Miroir de `normaliserSaisie` du web.
 */
export function normaliser(saisie: string): string {
  return affichage(saisie).slice(0, TAILLE_MAX);
}
