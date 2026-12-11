/**
 * Les gestes « rendre disponible » encore en file, et ce qu'il reste à rendre
 * disponible avant une saisie de stock dans un entrepôt.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UN GESTE EN FILE COMPTE, MAIS L'ENTRÉE DOIT EN DÉPENDRE.                │
 * │                                                                          │
 * │ « Rendre disponible ici » hors ligne n'écrit pas la table tirée : seul   │
 * │ le tirage l'écrit. Sans lire le journal, la feuille reproposerait le     │
 * │ même geste à l'infini. Et l'entrée qui suit doit DÉPENDRE de ce geste    │
 * │ (`dependsOn`) : partie seule, elle serait refusée pour un article encore │
 * │ indisponible au serveur, donc mise en quarantaine.                       │
 * │                                                                          │
 * │ UN RETRAIT EN FILE COMPTE AUSSI. Le serveur l'appliquera avant la saisie │
 * │ qui suit : l'ignorer laisserait proposer un article qu'on vient de       │
 * │ retirer, et la saisie serait refusée à l'envoi.                          │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * Module PUR : il s'éprouve sans base.
 */

/** Le corps d'un acte `product.make_available`. */
export interface CorpsRendreDisponible {
  product: string;
  warehouses: string[];
}

/** Ce qu'une saisie doit savoir de la disponibilité de ses articles. */
export interface EtatDisponibilite {
  /** Indisponibles ici, gestes en file compris : la saisie serait refusée. */
  manquants: string[];
  /** Les actes en file dont la saisie doit dépendre. */
  dependances: string[];
}

/**
 * Les gestes en file sur l'entrepôt, réduits à ce que cette décision lit (le
 * détail est `GestesDeLEntrepot`, dans `disponibilite-article.ts`).
 */
export interface GestesPourSaisie {
  acteDAjout: ReadonlyMap<string, string>;
  retires: readonly string[];
  avecRetrait: ReadonlySet<string>;
}

/**
 * Le dernier geste en file l'emporte sur la table tirée :
 * - un RETRAIT : l'article manque (le serveur l'appliquera avant la saisie) ;
 * - un AJOUT : l'article est disponible, et la saisie DÉPEND de cet ajout
 *   seulement si sa disponibilité REPOSE sur lui (indisponible dans la table,
 *   ou un retrait en file avant lui). Dépendre d'un ajout inutile ferait
 *   refuser la saisie si cet ajout l'était, pour un article déjà disponible.
 */
export function etatDisponibilite(
  ids: readonly string[],
  indisponibles: ReadonlySet<string>,
  gestes: GestesPourSaisie
): EtatDisponibilite {
  const retires = new Set(gestes.retires);
  const manquants: string[] = [];
  const dependances = new Set<string>();
  for (const id of new Set(ids)) {
    const acte = gestes.acteDAjout.get(id);
    if (acte) {
      if (indisponibles.has(id) || gestes.avecRetrait.has(id)) dependances.add(acte);
    } else if (retires.has(id) || indisponibles.has(id)) {
      manquants.push(id);
    }
  }
  return { manquants, dependances: [...dependances] };
}
