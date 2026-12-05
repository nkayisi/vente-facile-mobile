/**
 * Les boutons de la barre du haut : une icône sur un téléphone, une icône ET
 * son libellé là où il y a la place.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UNE ICÔNE SEULE N'EST UNE ÉCONOMIE QUE SUR UN TÉLÉPHONE.                │
 * │                                                                          │
 * │ Sur le rk3568, quatre ronds de 44 points flottaient dans une barre de    │
 * │ 1 600 points, et rien ne disait que la coche voulait dire « synchronisé »│
 * │ ni l'écran « thème automatique » (relevé par l'utilisateur, 2026-11-21). │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ LA CIBLE GARDE LA HAUTEUR D'UNE CIBLE (`useCibles().min`), même avec son
 * libellé. Les voisines se touchent : aucune n'a de débord (`Pressable` n'en
 * pose plus par défaut).
 */
import type { ViewStyle } from "react-native";

import { useDisposition } from "./disposition";
import { afficheLibelles } from "./disposition-regles";

export function useLibellesDeBarre(): boolean {
  return afficheLibelles(useDisposition().largeur);
}

/** `cible` : `useCibles().min`, la hauteur d'une cible sur cet écran. */
export function styleDeCible(avecLibelle: boolean, cible: number): ViewStyle {
  return avecLibelle
    ? { height: cible, paddingHorizontal: 10 }
    : { width: cible, height: cible };
}
