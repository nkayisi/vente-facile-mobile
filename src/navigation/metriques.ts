/**
 * Mesures de la coquille, à un seul endroit.
 */
import { cibles } from "@/ui/cibles";
import { corpsQuiTient, type CorpsTexte } from "@/ui/typographie";

/**
 * Hauteur de la barre d'onglets, HORS zone sûre.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ 56 ÉTAIT FAUX DE SEPT POINTS, ET LA VALEUR ÉTAIT ÉCRITE DEUX FOIS.      │
 * │                                                                          │
 * │ `expo-router` vendorise `bottom-tabs` depuis le SDK 57, et sa constante  │
 * │ vaut 49 (`TABBAR_HEIGHT_UIKIT`, `views/BottomTabBar.js`) ;               │
 * │ `getTabBarHeight` rend `49 + insets.bottom`. Le `Fab` ajoutant son       │
 * │ propre écart de seize points, le bouton flottait à vingt-trois points de │
 * │ la barre : assez pour qu'on le lise détaché de l'écran plutôt que posé   │
 * │ dessus. La valeur vivait en outre dans deux fichiers, qui pouvaient      │
 * │ diverger sans que rien ne le signale.                                    │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ Ce n'est PAS la hauteur totale : la zone sûre s'y ajoute, et sur un iPhone
 * elle vaut trente-quatre points de plus. C'est donc à l'APPELANT d'ajouter
 * `insets.bottom`.
 *
 * ⚠ ET ELLE NE SERT QU'À CE QUI EST MONTÉ AU-DESSUS DU NAVIGATEUR D'ONGLETS.
 * Le `Toast` en est le seul cas : son fournisseur sert aussi les écrans plein
 * écran du comptoir, donc son cadre est la fenêtre entière. Un composant posé
 * DANS un écran d'onglet - un `Fab`, par exemple - n'a rien à ajouter : le
 * navigateur dimensionne la scène au-dessus de sa barre, et l'ajouter compte
 * la barre deux fois. Mesuré : quatre-vingt-neuf points de vide sous le `Fab`
 * de l'onglet Inventaire, contre seize après retrait. Voir `ui/fab.tsx`.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ POURQUOI PAS `useBottomTabBarHeight`, pour que le prochain ne le refasse │
 * │ pas.                                                                     │
 * │                                                                          │
 * │ Il est techniquement joignable - `expo-router/build/react-navigation/    │
 * │ bottom-tabs`, sans champ `exports`, donc sans dépendance nouvelle et     │
 * │ sans la seconde copie de react-navigation que `(tabs)/_layout.tsx`       │
 * │ interdit. Écarté quand même :                                            │
 * │                                                                          │
 * │  - `expo-router/build/**` est un chemin de BUILD privé, qui a déjà       │
 * │    changé de forme entre SDK. Une mise à jour d'Expo casserait l'import  │
 * │    à la compilation, sur un écran d'onglet, sans qu'aucun test le voie.  │
 * │  - la valeur qu'il rend INCLUT DÉJÀ `insets.bottom` : il faudrait donc   │
 * │    retirer l'addition chez l'appelant, croisement facile à rater qui     │
 * │    doublerait la zone sûre. `ui/doctrine.test.ts` porte une section      │
 * │    entière « un seul propriétaire par bord » parce que ce piège a déjà   │
 * │    été payé ici.                                                         │
 * │  - sa seule variabilité (`isCompact`) n'est vraie qu'en PAYSAGE sur      │
 * │    iPhone. Un POS Android en portrait, l'usage entier de ce produit,     │
 * │    rend toujours 49.                                                     │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
export const HAUTEUR_ONGLETS = 49;

/**
 * Ce qu'il faut poser sur `tabBarStyle` pour que la barre franchisse une marge
 * basse MENTEUSE, sans la compter deux fois quand elle est juste.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LES DEUX CLÉS VONT ENSEMBLE, ET DANS CET ORDRE DE RAISONNEMENT.         │
 * │                                                                          │
 * │ `getTabBarHeight` (expo-router, `views/BottomTabBar.js`) lit un `height` │
 * │ NUMÉRIQUE du style et le prend pour la hauteur TOTALE, marge comprise :  │
 * │ sans lui, la barre garderait `49 + inset` et notre rembourrage rognerait │
 * │ les icônes. Et `tabBarStyle` est appliqué EN DERNIER dans son tableau de │
 * │ styles, donc son `paddingBottom` écrase celui que la barre calcule       │
 * │ elle-même - c'est ce qui empêche l'addition d'avoir lieu deux fois.      │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ QUAND LE SYSTÈME NE MENT PAS, `bas` vaut exactement `insets.bottom` et ces
 * deux lignes redonnent la géométrie d'origine. Ce n'est donc pas une couche
 * posée par-dessus : c'est la même formule, avec une entrée corrigée. C'est ce
 * qui la rend sûre à livrer sans avoir vu le défaut.
 *
 * ⚠ ET C'EST POURQUOI ELLE PREND LA MARGE, JAMAIS UNE « COMPENSATION ». Une
 * soustraction faite chez l'appelant pourrait se tromper de sens, et personne
 * ne le verrait sur un appareil sain.
 */
export function styleBarreOnglets(
  bas: number,
  facteur = 1
): {
  height: number;
  paddingBottom: number;
} {
  return { height: hauteurOnglets(facteur) + bas, paddingBottom: bas };
}

/**
 * La hauteur de la barre, HORS zone sûre, sur un écran de ce facteur.
 *
 * ⚠ 49 NE SUFFIT QUE SUR UN PETIT TÉLÉPHONE. Un bouton d'onglet fait la hauteur
 * de la barre moins son filet du haut : 48, la cible minimale du plancher. Dès
 * le palier suivant (un téléphone de 400 points et plus, c'est-à-dire presque
 * tous) la cible passe à 51, et la barre restait à 49 : les onglets étaient les
 * seules cibles de l'application à ne pas suivre. Sur le terminal, 61.
 */
export function hauteurOnglets(facteur: number): number {
  return Math.max(HAUTEUR_ONGLETS, cibles(facteur).min + 1);
}

/**
 * Le retrait d'un bouton d'onglet, de chaque côté : `tabVerticalUiKit` de la
 * barre vendorisée par expo-router (`views/BottomTabItem.js`, `padding: 5`).
 * Mesuré sur l'émulateur à 360 points : bouton de 72, libellé de 62.
 */
export const RETRAIT_ONGLET = 5;

/**
 * La taille d'une icône de navigation, en points d'un téléphone. `Icon` la
 * multiplie par le facteur de l'écran.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE CONTENU DES RANGÉES N'AVAIT PAS SUIVI LEUR HAUTEUR.                  │
 * │                                                                          │
 * │ Les rangées du menu ont été portées à la cible tactile de Material (48   │
 * │ points, 60 sur le terminal) ; leurs icônes sont restées à 18, recopiées  │
 * │ d'une rangée web de 36 points. Mesuré sur l'émulateur à 448 points :     │
 * │ rangée de 51, icône de 19, soit 37 % de la hauteur, là où le back-office │
 * │ en occupe 44 % (16 dans 36) et Material 43 % (24 dans 56). Le contenu    │
 * │ flottait au milieu d'une rangée généreuse, et les marchands le disaient  │
 * │ : des libellés trop petits dans des boutons qui, eux, allaient bien.     │
 * │                                                                          │
 * │ ⚠ 22 N'EST PAS UNE VALEUR NEUVE : c'est celle que la BARRE D'ONGLETS     │
 * │ emploie déjà pour les mêmes sections (`(tabs)/_layout.tsx`). Le menu     │
 * │ latéral est la même navigation réarrangée ; il n'avait aucune raison     │
 * │ d'écrire ses glyphes plus petits que la barre du bas.                    │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ UNE SEULE TAILLE POUR TOUTE LA COLONNE, entrées de section comme lignes de
 * « Moi » et de « Cet appareil ». Le retrait hiérarchique se fait par la
 * COULEUR, comme Material : des glyphes de tailles différentes alignés dans une
 * même colonne verticale se lisent comme un défaut, pas comme une hiérarchie.
 */
export const ICONE_NAVIGATION = 22;

/**
 * L'indicateur de l'entrée active (le chevron) : SUBORDONNÉ à l'icône de tête.
 * À taille égale, il se lirait comme un second objet de la rangée, alors qu'il
 * ne fait que répéter ce que le fond orange dit déjà.
 */
export const ICONE_INDICATEUR = 18;

/**
 * Le corps des libellés de la barre d'onglets : la légende de l'échelle, et
 * UN SEUL pour les cinq boutons.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ « PARAMÈTRES » SORTAIT « PARAMÈTR… » SUR UN TÉLÉPHONE DE 360 POINTS.    │
 * │                                                                          │
 * │ Un bouton y dispose d'un cinquième de la largeur, soit 62 points de      │
 * │ libellé, et la légende passée de 10,5 à 12 ne tenait plus. Réduire le    │
 * │ seul libellé trop long donnerait une barre à deux tailles, qui se lit    │
 * │ comme un défaut ; on réduit la série entière, et seulement de ce qu'il   │
 * │ faut. Sur un téléphone plus large, rien ne change.                       │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
export function corpsDesOnglets(
  libelles: readonly string[],
  facteur: number,
  largeurBarre: number
): CorpsTexte {
  const parBouton = libelles.length > 0 ? largeurBarre / libelles.length : 0;
  return corpsQuiTient(libelles, "xs", facteur, parBouton - 2 * RETRAIT_ONGLET);
}
