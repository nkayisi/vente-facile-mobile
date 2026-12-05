/**
 * Typographie.
 *
 * Une seule échelle, nommée par rôle et non par taille : un écran qui écrit
 * `variant="h2"` reste juste si l'échelle bouge, un écran qui écrit
 * `text-xl` ne l'est plus.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LA TAILLE NE VIENT PAS DE NATIVEWIND, ELLE VIENT DE `typographie.ts`.   │
 * │                                                                          │
 * │ NativeWind comptait les `rem` sur une base de 14 : `text-base` sortait   │
 * │ à 14 points, `text-xs` à 10,5. `Text` retire donc la classe de taille    │
 * │ (celle de la variante, ou celle que l'appelant a passée) et pose le      │
 * │ corps de l'échelle en style : 16 points au moins pour le corps, 12 pour  │
 * │ une légende, et davantage sur un écran plus large.                       │
 * │                                                                          │
 * │ ⚠ UNE TAILLE ÉCRITE À LA MAIN (`text-[11px]`, `fontSize: 10`) ÉCHAPPE À  │
 * │ L'ÉCHELLE : elle ne grandit pas sur une tablette, et elle peut passer    │
 * │ sous le minimum. `ui/doctrine.test.ts` les refuse.                       │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * `numeric` passe la police en chiffres tabulaires. Le web le fait partout où
 * des montants s'empilent, et c'est encore plus visible sur un écran étroit :
 * sans cela, une colonne de prix ondule et devient pénible à balayer.
 */
import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from "react-native";

import { fusionner } from "./classes";
import { useEchelleSysteme, useFacteurTexte } from "./disposition";
import { ECHELLE_SYSTEME_MAX, corpsDe, separerTaille } from "./typographie";

export type TextVariant =
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "bodyLarge"
  | "body"
  | "bodySmall"
  | "label"
  | "caption"
  | "muted"
  | "error";

/**
 * Les tailles s'écrivent encore en classes Tailwind (`text-sm`) : c'est le
 * vocabulaire que `fusionner` sait départager, et celui que l'appelant emploie
 * pour en changer. `Text` les traduit par l'échelle, voir plus bas.
 *
 * Chaque variante pose une FAMILLE (`font-sans-bold`), jamais une graisse
 * (`font-bold`). Sur Android, une famille custom ne synthetise pas les
 * graisses : `font-bold` sur Inter rendrait du regular, en silence. Un test
 * interdit les classes de graisse dans tout `src/`.
 */
const VARIANTS: Record<TextVariant, string> = {
  h1: "text-3xl font-sans-bold text-foreground",
  h2: "text-2xl font-sans-bold text-foreground",
  h3: "text-xl font-sans-semibold text-foreground",
  h4: "text-lg font-sans-semibold text-foreground",
  bodyLarge: "text-lg font-sans text-foreground",
  body: "text-base font-sans text-foreground",
  bodySmall: "text-sm font-sans text-foreground",
  label: "text-sm font-sans-medium text-foreground",
  caption: "text-xs font-sans text-muted-foreground",
  muted: "text-sm font-sans text-muted-foreground",
  error: "text-sm font-sans text-destructive",
};

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  /** Chiffres à chasse fixe : à poser sur tout montant et toute quantité. */
  numeric?: boolean;
  className?: string;
}

const TABULAIRE: TextStyle = { fontVariant: ["tabular-nums"] };

export function Text({
  variant = "body",
  numeric = false,
  className,
  style,
  // La police choisie dans les réglages du système est suivie, jusqu'à 1,3 :
  // voir `ECHELLE_SYSTEME_MAX`. Un libellé ajusté à une largeur fixe passe
  // `allowFontScaling={false}` et intègre lui-même le réglage.
  maxFontSizeMultiplier = ECHELLE_SYSTEME_MAX,
  allowFontScaling,
  ...rest
}: TextProps) {
  const facteur = useFacteurTexte();
  const echelleSysteme = useEchelleSysteme();
  // La variante perd ce que l'appelant redéfinit : sans ce retrait,
  // `text-destructive` et `text-2xl` sont SANS EFFET sur une variante qui
  // porte déjà une couleur ou une taille. Voir `ui/classes.ts`.
  const { reste, taille } = separerTaille(fusionner(VARIANTS[variant], className));
  /*
   * ┌────────────────────────────────────────────────────────────────────────┐
   * │ LA POLICE DU SYSTÈME EST APPLIQUÉE ICI, ET PAS PAR ANDROID.            │
   * │                                                                        │
   * │ Mesuré sur l'émulateur : `maxFontSizeMultiplier` plafonne bien le      │
   * │ CORPS à 1,3, mais l'interligne, lui, suivait le réglage jusqu'au bout. │
   * │ À 2,0, « Ventes totales » restait à la même largeur et sa ligne       │
   * │ passait de 63 à 87 pixels : du blanc entre les lignes, et le bandeau  │
   * │ de stock des cartes du comptoir qui recouvrait l'image. Corps et       │
   * │ interligne sont donc multipliés ENSEMBLE par l'échelle plafonnée, et   │
   * │ le système n'y ajoute plus rien.                                       │
   * │                                                                        │
   * │ Un appelant qui coupe lui-même le réglage (`allowFontScaling={false}`, │
   * │ un libellé ajusté à une largeur fixe) l'a déjà intégré : on ne le      │
   * │ multiplie pas une seconde fois.                                        │
   * └────────────────────────────────────────────────────────────────────────┘
   */
  const echelle = allowFontScaling === false ? 1 : echelleSysteme;
  return (
    <RNText
      className={reste}
      // Le style de l'appelant vient en DERNIER : un `lineHeight` qu'il pose
      // lui-même l'emporte sur celui de l'échelle.
      style={[
        taille ? corpsDe(taille, facteur * echelle) : null,
        numeric ? TABULAIRE : null,
        style,
      ]}
      // Sans taille connue (aucun cas aujourd'hui), on laisse le système faire.
      allowFontScaling={taille ? false : allowFontScaling}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      {...rest}
    />
  );
}
