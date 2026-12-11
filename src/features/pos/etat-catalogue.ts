/**
 * Pourquoi la grille du comptoir est vide, et ce qu'on en dit au caissier.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ « CATALOGUE VIDE · SYNCHRONISEZ » ÉTAIT FAUX UNE FOIS SUR DEUX.         │
 * │                                                                          │
 * │ `vendable()` exige `is_active` ET `is_sellable`. Un catalogue descendu   │
 * │ sans ces deux drapeaux - un import, une fiche créée au back-office et    │
 * │ laissée hors vente - rend ZÉRO article, sous un message qui envoie le    │
 * │ caissier synchroniser. Il synchronise, tout réussit, la grille reste     │
 * │ vide. Il recommence. Rien dans l'application ne lui dit que les articles │
 * │ sont là et que c'est leur réglage qui les retient.                       │
 * │                                                                          │
 * │ On ne peut donc pas composer le message depuis le seul résultat filtré : │
 * │ il faut savoir ce que la table CONTIENT, pas seulement ce qu'elle rend.  │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ DEUX DES QUATRE PISTES DU RETOUR DE TEST NE VIDENT PAS LA GRILLE, et ce
 * module ne leur invente donc aucun message :
 *
 *   - un INVENTAIRE en cours ne retire rien : les articles verrouillés sont
 *     rendus, portant la référence de la session, et un bandeau les annonce
 *     au-dessus de la grille. Ils s'ajoutent même au panier ; c'est
 *     l'encaissement qui se ferme ;
 *   - une CAISSE SANS ENTREPÔT ne retire rien non plus : les jointures de
 *     stock sont externes, et le stock sort « inconnu » plutôt qu'absent.
 *
 * Leur inventer une cause ici ferait afficher une explication qui ne
 * correspond à rien, ce qui est pire que le message trop général d'origine.
 */
import { PAS_DISPONIBLE_ICI } from "@vente-facile/core";

import type { IconName } from "@/ui";

/** Ce que la table CONTIENT, et ce que l'écran DEMANDE. */
export interface DiagnosticCatalogue {
  /** Lignes de `products` non supprimées, tous drapeaux confondus. */
  recus: number;
  /**
   * Celles qui passent le filtre de vendabilité du comptoir.
   *
   * ⚠ Il n'y a plus de compteur de « visibles » : le comptoir montre TOUT le
   * catalogue vendable (décision 4), donc aucune affectation d'entrepôt ne
   * peut plus vider la grille. La cause « périmètre » est partie avec lui.
   */
  vendables: number;
  /**
   * Vendables ET disponibles dans l'entrepôt de la caisse. `null` ou absent :
   * la règle de disponibilité ne s'applique pas encore (table pas tirée en
   * entier, ou caisse sans entrepôt).
   */
  ici?: number | null;
  /** Vendables qui répondent au filtre, mais disponibles AILLEURS seulement. */
  ailleurs?: number;
  /** Un terme de recherche est saisi. */
  recherche: boolean;
  /** Une rubrique est sélectionnée. */
  rubrique: boolean;
}

export type CauseGrilleVide =
  /** La table est vide : le tirage n'a rien déposé. */
  | "catalogue-absent"
  /** Des articles sont là, aucun n'est marqué en vente. */
  | "aucun-vendable"
  /** Des articles sont en vente, aucun n'est disponible dans cet entrepôt. */
  | "assortiment-vide"
  /**
   * Le terme trouve des articles, mais ailleurs seulement. ⚠ Jamais de
   * proposition de création : ce serait un doublon (décision 20).
   */
  | "ailleurs"
  /** Le catalogue est vendable, c'est le terme qui ne trouve rien. */
  | "recherche"
  /** Le catalogue est vendable, c'est la rubrique qui est vide. */
  | "rubrique"
  /**
   * Rien ne filtre, et il y a pourtant des articles visibles.
   *
   * ⚠ C'EST LA CAUSE QU'ON NE SAIT PAS NOMMER, et il faut qu'elle existe. La
   * fonction retombait sur `"rubrique"` par défaut : elle affirmait donc une
   * cause qu'elle n'avait pas mesurée, et le message envoyait choisir « Tout »
   * alors que « Tout » était déjà sélectionné. Mieux vaut dire qu'on ne sait
   * pas et offrir une synchronisation que donner une fausse piste.
   */
  | "indetermine";

export interface MessageGrilleVide {
  cause: CauseGrilleVide;
  icone: IconName;
  titre: string;
  message: string;
  /**
   * Une synchronisation lève-t-elle cette cause ?
   *
   * ┌────────────────────────────────────────────────────────────────────────┐
   * │ LA DISTINCTION EST STRUCTURELLE, ET ELLE NE PEUT PAS ÊTRE TEXTUELLE.  │
   * │                                                                        │
   * │ Le message d'« aucun article en vente » PARLE de synchronisation, pour │
   * │ dire qu'elle n'y changera rien. Un garde-fou qui chercherait le mot    │
   * │ dans la prose crierait donc sur la phrase la plus utile de l'écran -   │
   * │ et un garde-fou qui crie sur du code légitime finit désactivé.         │
   * │                                                                        │
   * │ Ce drapeau porte la décision ; la prose ne fait que l'expliquer. Il    │
   * │ décide aussi du BOUTON de l'état vide : on n'offre un geste que là où  │
   * │ il aboutit.                                                            │
   * └────────────────────────────────────────────────────────────────────────┘
   */
  leveParSynchronisation: boolean;
  /**
   * Proposer de CRÉER l'article cherché ? Seulement quand c'est le TERME qui
   * vide la grille : sur un catalogue absent ou sans article en vente, créer
   * ne réglerait rien, et l'article existe peut-être déjà au serveur.
   * Structurel, comme `leveParSynchronisation`, pour la même raison.
   */
  proposeCreation: boolean;
}

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LES CAUSES STRUCTURELLES PASSENT AVANT LES FILTRES, ET L'ORDRE EST TOUT.│
 * │                                                                          │
 * │ Sur un catalogue absent, « Aucun article trouvé · essayez un autre mot » │
 * │ est un mensonge : il n'y a pas d'autre mot à essayer. Le terme saisi ne  │
 * │ devient une explication que lorsqu'il existe réellement quelque chose à  │
 * │ chercher.                                                                │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
export function causeGrilleVide(d: DiagnosticCatalogue): CauseGrilleVide {
  if (d.recus === 0) return "catalogue-absent";
  if (d.vendables === 0) return "aucun-vendable";
  if (d.ici === 0) return "assortiment-vide";
  if (d.recherche && (d.ailleurs ?? 0) > 0) return "ailleurs";
  if (d.recherche) return "recherche";
  // ⚠ ON LIT ENFIN `d.rubrique`. Le champ était déclaré, collecté par l'écran
  //   et lu NULLE PART : la fonction retombait sur `"rubrique"` quel que soit
  //   l'état du filtre, donc elle envoyait le caissier choisir « Tout » sur un
  //   écran où « Tout » était déjà sélectionné.
  if (d.rubrique) return "rubrique";
  return "indetermine";
}

/**
 * Le message rendu par l'état vide de la grille.
 *
 * Chaque cause NOMME le geste qui la lève, et chez QUI il se fait : une cause
 * qu'on ne peut pas corriger depuis le comptoir doit dire où aller, sinon le
 * caissier retente indéfiniment le seul geste qu'il connaisse.
 */
export function messageGrilleVide(d: DiagnosticCatalogue): MessageGrilleVide {
  const cause = causeGrilleVide(d);

  switch (cause) {
    case "catalogue-absent":
      return {
        cause,
        icone: "Package",
        titre: "Catalogue vide",
        message: "Synchronisez pour recevoir le catalogue de votre organisation.",
        leveParSynchronisation: true,
        proposeCreation: false,
      };

    case "aucun-vendable":
      // Le NOMBRE compte : il prouve au caissier que la synchronisation a
      // fonctionné, donc que la refaire n'y changera rien.
      return {
        cause,
        icone: "PackageX",
        titre: "Aucun article en vente",
        message:
          `${d.recus} ${d.recus === 1 ? "article est bien reçu" : "articles sont bien reçus"}, ` +
          "mais aucun n'est marqué en vente. Cela se règle au back-office, sur la fiche de " +
          "l'article : synchroniser n'y changera rien.",
        leveParSynchronisation: false,
        proposeCreation: false,
      };

    case "assortiment-vide":
      return {
        cause,
        icone: "Store",
        titre: "Aucun article vendable dans cet entrepôt",
        message: "Rendez des articles disponibles dans cet entrepôt depuis leur fiche.",
        leveParSynchronisation: true,
        proposeCreation: false,
      };

    case "ailleurs":
      // Décision 12 : on le DIT, sans aucun bouton. Le caissier ne gère pas
      // l'assortiment, et créer l'article ferait un doublon.
      return {
        cause,
        icone: "Store",
        titre: "Pas disponible ici",
        message:
          (d.ailleurs ?? 0) > 1
            ? "Ces articles ne sont pas disponibles dans cet entrepôt."
            : PAS_DISPONIBLE_ICI,
        leveParSynchronisation: false,
        proposeCreation: false,
      };

    case "recherche":
      return {
        cause,
        icone: "Package",
        titre: "Aucun article trouvé",
        message: "Essayez un autre mot, scannez le code-barres, ou créez l'article.",
        leveParSynchronisation: false,
        proposeCreation: true,
      };

    case "rubrique":
      return {
        cause,
        icone: "Package",
        titre: "Aucun article dans cette rubrique",
        message: "Choisissez « Tout » pour revoir le catalogue entier.",
        leveParSynchronisation: false,
        proposeCreation: false,
      };

    case "indetermine":
      // On ne propose AUCUN geste précis, et c'est délibéré : inventer une
      // cause ferait envoyer le caissier corriger ce qui n'est pas en cause.
      // Une synchronisation est le seul geste qui ne peut pas nuire.
      return {
        cause,
        icone: "Package",
        titre: "Aucun article à afficher",
        message:
          "Aucun filtre n'est actif. Synchronisez, et si la grille reste vide, " +
          "signalez-le : le catalogue est arrivé mais rien ne s'affiche.",
        leveParSynchronisation: true,
        proposeCreation: false,
      };
  }
}
