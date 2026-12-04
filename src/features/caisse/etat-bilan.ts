/**
 * Ce que la feuille « Bilan de caisse » montre, d'après ses deux dernières
 * réponses. Module PUR : la feuille ne fait que lire ce qu'il rend.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UNE RELECTURE RATÉE N'EFFACE PAS LE BILAN QU'ON LISAIT.                 │
 * │                                                                          │
 * │ La feuille relançait sa demande à chaque changement de réseau : une     │
 * │ coupure brève la faisait échouer, et le tableau disparaissait pour le   │
 * │ message hors ligne, en pleine lecture de la Synthèse. C'est le défaut   │
 * │ que l'écran des créances a déjà corrigé : on garde le dernier état      │
 * │ connu, et on DIT qu'il date (« lu à 14:07 »).                           │
 * │                                                                          │
 * │ Seulement pour la MÊME vue et le MÊME tri : après un changement de tri  │
 * │ qui échoue, l'ancien tableau se lirait comme le bilan du tri choisi.   │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
import type { BilanCaisse } from "./rapport-caisse";

/** La réponse d'une demande : le bilan, ou l'échec et sa nature. */
export type ReponseBilan = {
  /** La demande à laquelle elle répond (vue, tri et essai). */
  cle: string;
  /** La fenêtre et le tri seuls, sans l'essai : ce qui fait « le même bilan ». */
  cleBilan: string;
  bilan: BilanCaisse | null;
  erreur: { horsLigne: boolean; message: string } | null;
};

/** Le dernier bilan RÉUSSI, et l'heure à laquelle on l'a lu. */
export type BilanLu = {
  cleBilan: string;
  bilan: BilanCaisse;
  /** En millisecondes depuis l'époque. */
  luA: number;
};

export type EtatDuBilan = {
  /** Le tableau à montrer, ou rien. */
  bilan: BilanCaisse | null;
  /** Une demande pour la clé courante n'a pas encore répondu. */
  chargement: boolean;
  /** L'échec de la dernière demande, s'il y en a un. */
  erreur: ReponseBilan["erreur"];
  /**
   * L'heure de lecture du tableau montré quand il est GARDÉ malgré un échec :
   * c'est elle que le bandeau écrit. Nulle quand le tableau est frais.
   */
  luA: number | null;
};

export function etatDuBilan({
  cle,
  cleBilan,
  reponse,
  lu,
}: {
  cle: string;
  cleBilan: string;
  reponse: ReponseBilan | null;
  lu: BilanLu | null;
}): EtatDuBilan {
  // Pendant un chargement, le dernier tableau lu reste à l'écran, en
  // sourdine : un tableau qui disparaît se lit comme un bilan vide.
  if (reponse?.cle !== cle) {
    return { bilan: lu?.bilan ?? null, chargement: true, erreur: null, luA: null };
  }
  if (!reponse.erreur) {
    return { bilan: reponse.bilan, chargement: false, erreur: null, luA: null };
  }
  const garde = lu && lu.cleBilan === cleBilan ? lu : null;
  return {
    bilan: garde?.bilan ?? null,
    chargement: false,
    erreur: reponse.erreur,
    luA: garde?.luA ?? null,
  };
}

/**
 * Faut-il redemander au retour du réseau ? Seulement si la dernière demande,
 * pour la clé courante, a échoué : une coupure suivie d'un retour ne doit pas
 * relire un bilan qui s'était bien chargé.
 */
export function relireAuRetour({
  enLigne,
  etaitEnLigne,
  cle,
  reponse,
}: {
  enLigne: boolean;
  etaitEnLigne: boolean;
  cle: string;
  reponse: ReponseBilan | null;
}): boolean {
  return enLigne && !etaitEnLigne && reponse?.cle === cle && reponse.erreur !== null;
}
