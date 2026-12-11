/**
 * Les règles de péremption du terminal, PURES : elles s'éprouvent sans base.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UNE DATE DE LOT EST UN JOUR, RANGÉ EN MINUIT UTC.                       │
 * │                                                                          │
 * │ Le tirage écrit « 2026-12-31 » en minuit UTC (`sync/coerce.ts`). Tout se │
 * │ compare donc à minuit UTC du JOUR LOCAL du marchand                      │
 * │ (`minuitUTCDuJour`), jamais à `Date.now()` : à Kinshasa, un lot daté     │
 * │ d'aujourd'hui serait sinon périmé dès une heure du matin, et à l'ouest   │
 * │ de Greenwich la veille au soir.                                          │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * L'état reprend `etatPeremption` du noyau (les valeurs du serveur) : un lot
 * daté d'AUJOURD'HUI n'est pas périmé, il l'est le lendemain.
 */
import { etatPeremption, FENETRE_PAR_DEFAUT, type EtatPeremption } from "@vente-facile/core";

import { jourDepuisMinuitUTC, jourISO, minuitUTCDuJour } from "./dates";

const UN_JOUR_MS = 86_400_000;

/** La date d'un lot tiré, en jour ISO (« 2026-12-31 »), ou `null`. */
export function jourDuLot(expiry: Date | null | undefined): string | null {
  const jour = jourDepuisMinuitUTC(expiry ?? null);
  return jour ? jourISO(jour) : null;
}

/** L'état d'un lot tiré, au jour local et à la fenêtre de l'établissement. */
export function etatDuLot(
  expiry: Date | null | undefined,
  maintenant: Date,
  fenetre: number = FENETRE_PAR_DEFAUT
): EtatPeremption {
  return etatPeremption(jourDuLot(expiry), jourISO(maintenant), fenetre);
}

/**
 * Les bornes SQL d'un état, en millisecondes de minuit UTC.
 *
 * - périmé : avant aujourd'hui ;
 * - bientôt : d'aujourd'hui à aujourd'hui + fenêtre, bornes comprises ;
 * - en date : au-delà.
 */
export function bornesPeremption(maintenant: Date, fenetre: number = FENETRE_PAR_DEFAUT) {
  const aujourdhui = minuitUTCDuJour(maintenant).getTime();
  return { aujourdhui, finFenetre: aujourdhui + fenetre * UN_JOUR_MS };
}

/** Une fenêtre lue en base, ramenée à ce que le serveur accepte (1 à 365). */
export function fenetreValable(brut: number | null | undefined): number {
  const n = Number(brut);
  if (!Number.isFinite(n) || n < 1) return FENETRE_PAR_DEFAUT;
  return Math.min(365, Math.round(n));
}

/** Au-delà d'un millième, une quantité compte ; en deçà c'est du bruit flottant. */
export const EPSILON_QUANTITE = 0.0005;

/**
 * Ce qu'il reste à un lot, en une étiquette COURTE : « Périmé », « Aujourd'hui »,
 * « Demain », « Dans 12 j », « Sans date ».
 *
 * Courte parce qu'elle vit sur une ligne à côté d'une quantité : la phrase
 * longue (« périmé depuis 105 jours ») s'y faisait couper en « depuis 1… »,
 * c'est-à-dire un nombre faux.
 */
export function etiquetteDuLot(reste: number | null): string {
  if (reste === null) return "Sans date";
  if (reste < 0) return "Périmé";
  if (reste === 0) return "Aujourd'hui";
  if (reste === 1) return "Demain";
  return `Dans ${reste} j`;
}
