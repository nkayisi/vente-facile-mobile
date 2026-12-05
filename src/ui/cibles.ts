/**
 * Les cibles tactiles : la taille de ce qu'on touche, à un seul endroit.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ ON VISAIT UNE ENTRÉE DE MENU ET ON DÉCLENCHAIT SA VOISINE.               │
 * │                                                                          │
 * │ Relevé sur le terminal de caisse. Quatre causes, qui se cumulaient :     │
 * │  - les classes `h-11`, `h-14` sortaient à 87,5 % (base `rem` de 14) ;    │
 * │  - un `hitSlop` de 8 posé par défaut sur chaque `Pressable` : deux       │
 * │    rangées empilées se partageaient une bande, et Android la donne à     │
 * │    celle du DESSOUS (`TouchTargetHelper.kt`). Reproduit : un appui à 5   │
 * │    points du bas de « Synchronisation » ouvrait « Opérations à           │
 * │    corriger » ;                                                          │
 * │  - la rétention par défaut de React Native (20 à 30 points) : appuyer    │
 * │    sur A, glisser sur B et relâcher déclenchait A ;                      │
 * │  - un terminal de 10 pouces en densité 1 : un point y vaut 0,12 mm, au   │
 * │    lieu de 0,16. Le texte grandissait de 25 %, aucune cible ne suivait.  │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * La règle : la zone touchée est la boîte DESSINÉE (aucun `hitSlop` par
 * défaut), et la boîte est assez grande. Plancher Material de 48 points, 56 au
 * comptoir ; les mêmes paliers que le texte (`facteurTexte`), parce que c'est
 * la même raison : on lit, et on touche, un terminal posé sur un comptoir.
 *
 * Module PUR : aucun import, pour qu'il se teste sans appareil.
 */

export interface Cibles {
  /** Toute zone qu'on touche : bouton, rangée, entrée de menu. */
  min: number;
  /** Le comptoir : on y appuie vite, parfois avec un ongle. */
  pos: number;
  /** Un champ de saisie (Material : 56). */
  champ: number;
  /**
   * La hauteur DESSINÉE d'un contrôle compact (bouton `sm`, puce, filtre). Sa
   * zone touchée atteint `min` par un débord VERTICAL seul (`etirement`) :
   * deux puces voisines sur une rangée ne se partagent jamais rien.
   */
  compacte: number;
  /** Le débord vertical d'un contrôle compact, de chaque côté. */
  etirement: number;
}

/** Le plancher, à l'échelle 1 : celle d'un téléphone ordinaire. */
export const CIBLE_PLANCHER = { min: 48, pos: 56, champ: 56, compacte: 40 } as const;

/**
 * La tolérance de glissement d'un appui, de chaque côté : celle d'Android
 * (`ViewConfiguration.getScaledTouchSlop`, 8 dp). Au-delà, le doigt a quitté
 * la cible, et relâcher ne déclenche rien - surtout pas la cible de départ.
 */
export const TOLERANCE_APPUI = 8;

const enCache = new Map<number, Cibles>();

/**
 * Les cibles d'un écran, en points ENTIERS. Le même objet est rendu pour le
 * même facteur.
 */
export function cibles(facteur: number): Cibles {
  const connu = enCache.get(facteur);
  if (connu) return connu;
  const f = Math.max(1, facteur);
  const min = Math.round(CIBLE_PLANCHER.min * f);
  const compacte = Math.round(CIBLE_PLANCHER.compacte * f);
  const valeur: Cibles = {
    min,
    pos: Math.round(CIBLE_PLANCHER.pos * f),
    champ: Math.round(CIBLE_PLANCHER.champ * f),
    compacte,
    etirement: Math.ceil((min - compacte) / 2),
  };
  enCache.set(facteur, valeur);
  return valeur;
}

/**
 * Le débord d'un contrôle compact : VERTICAL seulement. Horizontalement, deux
 * puces d'une même rangée sont collées ; un débord latéral les ferait se
 * chevaucher, ce qui est précisément le défaut que ce module ferme.
 */
export function debordCompact(c: Cibles): { top: number; bottom: number; left: 0; right: 0 } {
  return { top: c.etirement, bottom: c.etirement, left: 0, right: 0 };
}
