/**
 * L'échelle des tailles de texte, PURE.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ TOUT LE TEXTE DE L'APPLICATION SORTAIT À 87,5 % DE SA TAILLE.           │
 * │                                                                          │
 * │ NativeWind convertit les `rem` de Tailwind au moment de compiler, sur    │
 * │ une base de QUATORZE (`withNativeWind`, `inlineRem = 14` par défaut) et  │
 * │ non de seize comme un navigateur. Le code, ses commentaires et ses tests │
 * │ ont pourtant été écrits en croyant `text-base` = 16 : relevé dans        │
 * │ `react-native-css-interop`, le rendu réel était                          │
 * │                                                                          │
 * │     text-xs   10,5   (légendes, aides sous les champs, badges)           │
 * │     text-sm   12,25  (tout le texte secondaire, les libellés, boutons)  │
 * │     text-base 14     (le corps de texte)                                 │
 * │                                                                          │
 * │ soit, partout, deux points sous la taille standard d'une application, et │
 * │ une légende sous le minimum qu'Apple et Material admettent (11). Les     │
 * │ marchands le disaient : « illisible, plus petit que la moyenne ».       │
 * │                                                                          │
 * │ Le texte ne passe donc plus par les `rem` : `Text` lit CETTE échelle et  │
 * │ pose la taille en points. L'espacement, lui, a été corrigé ensuite :     │
 * │ `metro.config.js` passe `inlineRem: 16`, et `h-11` vaut enfin 44 (il     │
 * │ valait 38,5). Voir `ui/cibles.ts`.                                       │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * **Le plancher est la taille standard des plateformes** : celle qu'a le
 * marchand sur le plus petit téléphone, et jamais moins. Elle est aussi celle
 * du back-office (Tailwind y compte en 16), si bien qu'un écran et sa page web
 * écrivent enfin à la même taille.
 *
 * **Au-dessus, elle suit la PLUS PETITE LARGEUR de l'écran**, par paliers.
 * C'est le critère d'Android (`sw600dp`, `sw840dp`) et il a deux raisons :
 *
 * - le texte ne change pas quand on tourne la tablette. Sur la largeur de la
 *   fenêtre, toute l'application changerait de corps à chaque rotation ;
 * - on lit l'ÉCRAN, pas la fenêtre : avant Android 15, le clavier réduit encore
 *   la fenêtre (le rk3568 est sous Android 11), et le texte rétrécirait à
 *   chaque saisie au comptoir.
 *
 * Un grand écran se lit de plus loin : un terminal posé sur un comptoir l'est
 * à deux longueurs de bras, un téléphone à une.
 */

/** Les tailles, nommées comme Tailwind : les classes `text-…` y renvoient. */
export type TailleTexte = "xs" | "sm" | "base" | "lg" | "xl" | "2xl" | "3xl" | "4xl";

export interface CorpsTexte {
  fontSize: number;
  lineHeight: number;
}

/**
 * Le plancher, en points. Un téléphone de moins de 400 points de large l'a tel
 * quel.
 *
 * Les trois tailles du quotidien SONT les standards :
 *
 * | Taille | Points | Material 3                 | Apple (HIG)      |
 * | ------ | ------ | -------------------------- | ---------------- |
 * | `xs`   | 12/16  | body small, label medium   | caption 1        |
 * | `sm`   | 14/20  | body medium, label large   | (footnote 13)    |
 * | `base` | 16/24  | body large                 | (body 17)        |
 *
 * Les titres suivent l'échelle de Tailwind, celle du back-office.
 */
export const ECHELLE_PLANCHER: Readonly<Record<TailleTexte, CorpsTexte>> = {
  xs: { fontSize: 12, lineHeight: 16 },
  sm: { fontSize: 14, lineHeight: 20 },
  base: { fontSize: 16, lineHeight: 24 },
  lg: { fontSize: 18, lineHeight: 28 },
  xl: { fontSize: 20, lineHeight: 28 },
  "2xl": { fontSize: 24, lineHeight: 32 },
  "3xl": { fontSize: 30, lineHeight: 36 },
  "4xl": { fontSize: 36, lineHeight: 40 },
};

/**
 * Aucun texte sous ce corps, nulle part. C'est la plus petite taille de
 * l'échelle, et un garde-fou de doctrine refuse toute taille écrite à la main.
 */
export const TAILLE_MINIMALE = ECHELLE_PLANCHER.xs.fontSize;

/**
 * Le seul corps qu'on s'autorise SOUS le minimum, et seulement pour un texte
 * qui, sinon, serait TRONQUÉ dans une boîte de largeur fixe : un montant dans
 * sa cellule (`StatValue`, `Mesure`), un libellé du rail de navigation. Un
 * montant tronqué est un faux montant ; à 11 points il reste vrai. C'est le
 * plus petit corps des deux plateformes (« caption 2 » d'Apple, « label
 * small » de Material). Les textes qui tiennent gardent le corps de l'échelle.
 */
export const TAILLE_DE_SECOURS = 11;

/**
 * Jusqu'où suivre la taille de police choisie dans les réglages du système.
 *
 * Elle s'applique PAR-DESSUS notre échelle : sans plafond, un réglage à 200 %
 * doublait un corps déjà agrandi sur le terminal, et un libellé de menu
 * débordait de sa largeur fixe. 1,3 suit le réglage d'un utilisateur qui voit
 * mal sans casser une seule mise en page (décision du 2026-12-05). Les
 * libellés à largeur fixe l'intègrent à leur propre calcul
 * (`corpsQuiTient`) et ne le laissent pas s'appliquer une seconde fois.
 */
export const ECHELLE_SYSTEME_MAX = 1.3;

/**
 * Les paliers, sur la plus petite largeur de l'écran. Chacun ajoute un point
 * au corps de texte, deux au dernier.
 *
 * | Plus petite largeur | Appareil                          | Corps |
 * | ------------------- | --------------------------------- | ----- |
 * | moins de 400        | téléphone (360, 384, 393)         | 16    |
 * | 400 à 599           | grand téléphone (412, 430, 448)   | 17    |
 * | 600 à 839           | tablette de 7 à 10 pouces         | 18    |
 * | 840 et plus         | grande tablette, terminal de caisse (rk3568 : 1 080) | 20 |
 *
 * 600 et 840 sont les seuils de Material (« medium », « expanded »).
 */
export const PALIERS_TEXTE: readonly { cote: number; facteur: number }[] = [
  { cote: 0, facteur: 1 },
  { cote: 400, facteur: 17 / 16 },
  { cote: 600, facteur: 18 / 16 },
  { cote: 840, facteur: 20 / 16 },
];

/** Le facteur d'un écran, d'après sa plus petite largeur en points. */
export function facteurTexte(plusPetiteLargeur: number): number {
  let facteur = PALIERS_TEXTE[0].facteur;
  for (const p of PALIERS_TEXTE) {
    if (plusPetiteLargeur >= p.cote) facteur = p.facteur;
  }
  return facteur;
}

const corpsEnCache = new Map<string, CorpsTexte>();

/**
 * Le corps d'une taille sur un écran donné, arrondi au point entier : un
 * corps fractionnaire se dessine flou sur un écran de densité 1, et c'est
 * précisément celle du terminal de caisse.
 *
 * ⚠ LE MÊME OBJET EST RENDU POUR LES MÊMES ENTRÉES. `Text` le pose en style à
 * chaque rendu ; une identité stable évite à React Native de le recomparer.
 */
export function corpsDe(taille: TailleTexte, facteur: number): CorpsTexte {
  const cle = `${taille}@${facteur}`;
  const connu = corpsEnCache.get(cle);
  if (connu) return connu;
  const base = ECHELLE_PLANCHER[taille];
  const corps: CorpsTexte = {
    fontSize: Math.max(TAILLE_MINIMALE, Math.round(base.fontSize * facteur)),
    lineHeight: Math.round(base.lineHeight * facteur),
  };
  corpsEnCache.set(cle, corps);
  return corps;
}

/**
 * La chasse d'un texte en Inter, en CORPS (1 = la taille de la police).
 *
 * Une estimation par familles de glyphes, assez fine pour trancher au point
 * près : « Paramètres » ne tient pas comme « Inventaire », alors que les deux
 * comptent dix caractères. Une lettre accentuée a la chasse de sa lettre de
 * base ; l'espace fine insécable des montants compte comme une espace étroite.
 *
 * ⚠ NI `normalize` NI `\p{…}` : Hermes n'embarque pas l'ICU complète, et ce
 * module est lu à chaque rendu d'un rail ou d'un axe. On compare des chaînes.
 *
 * ⚠ ELLE VALAIT 6,6 POINTS PAR CARACTÈRE EN DUR dans les deux graphiques, ce
 * qui n'était juste que pour une légende de 10,5. Gardée telle quelle sous une
 * légende de 15 (terminal), l'axe aurait placé deux fois trop d'étiquettes.
 */
const ETROITES = "il.,:;'’!|I\u202F\u00A0ìíîï";
const MOYENNES = "jtfr ()[]-/";
const LARGES = "mwMW%";
const CAPITALES = "ABCDEFGHJKLNOPQRSTUVXYZÀÂÄÇÉÈÊËÎÏÔÖÙÛÜ";

export function chasseDe(texte: string): number {
  let em = 0;
  for (const c of texte) {
    if (ETROITES.includes(c)) em += 0.27;
    else if (MOYENNES.includes(c)) em += 0.37;
    else if (LARGES.includes(c)) em += 0.88;
    else if (c >= "0" && c <= "9") em += 0.62;
    else if (c === "$") em += 0.62;
    else if (CAPITALES.includes(c)) em += 0.68;
    else em += 0.57;
  }
  return em;
}

/**
 * La largeur estimée d'un texte d'une ligne, en points, avec deux pour cent de
 * marge.
 *
 * ⚠ LA MARGE EST MESURÉE, PAS DEVINÉE. Libellés de la barre d'onglets en Inter
 * medium de 12, relevés sur l'émulateur : « Accueil » 42,7 points, « Caisse »
 * 38,7, « Stock » 32,7, « POS » 24,7. L'estimation nue tombe à moins de deux
 * pour cent de chacun, et toujours du côté le plus large une fois la marge
 * ajoutée. Quatre pour cent réduisaient « Paramètres » sur un téléphone de
 * 393 points, où il tient.
 */
export function largeurEstimee(texte: string, taille: TailleTexte, facteur: number): number {
  return chasseDe(texte) * corpsDe(taille, facteur).fontSize * 1.02;
}

/**
 * Le corps qui fait tenir un texte d'une ligne dans `largeur` points. Pour une
 * série (les entrées d'un rail, les onglets d'une barre), passer TOUS les
 * textes : le corps retenu est celui du plus large, et la série garde un
 * corps unique.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ CALCULÉ, ET SURTOUT PAS `adjustsFontSizeToFit`.                         │
 * │                                                                          │
 * │ Essayé sur le rail du comptoir (émulateur, 1 920 × 1 080, Android 16) :  │
 * │ « Ma journée » sortait « Ma » - le texte replié sur deux lignes, la      │
 * │ seconde jetée par `numberOfLines` - et « Abonnement » rétrécissait sans  │
 * │ tenir pour autant. Sur un montant, la même mécanique écrirait un FAUX    │
 * │ montant, la moitié de ses chiffres disparue sans ellipse.                │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * Le corps cède jusqu'à `TAILLE_DE_SECOURS`, jamais plus bas ; l'interligne,
 * lui, ne bouge pas, pour que la rangée garde sa hauteur. Un texte qui tient
 * garde le corps de l'échelle, au même objet près.
 */
export function corpsQuiTient(
  textes: string | readonly string[],
  taille: TailleTexte,
  facteur: number,
  largeur: number
): CorpsTexte {
  const corps = corpsDe(taille, facteur);
  const liste = typeof textes === "string" ? [textes] : textes;
  const besoin = Math.max(0, ...liste.map((t) => largeurEstimee(t, taille, facteur)));
  if (largeur <= 0 || besoin <= largeur) return corps;
  const fontSize = Math.max(TAILLE_DE_SECOURS, Math.floor((corps.fontSize * largeur) / besoin));
  return { fontSize, lineHeight: corps.lineHeight };
}

const CLASSES: Readonly<Record<string, TailleTexte>> = {
  "text-xs": "xs",
  "text-sm": "sm",
  "text-base": "base",
  "text-lg": "lg",
  "text-xl": "xl",
  "text-2xl": "2xl",
  "text-3xl": "3xl",
  "text-4xl": "4xl",
};

/** `text-2xl` → `2xl`, ou `null` pour toute autre classe. */
export function tailleDeClasse(classe: string): TailleTexte | null {
  return CLASSES[classe] ?? null;
}

export interface ClassesSeparees {
  /** Les classes, moins celle de la taille : NativeWind ne doit plus la voir. */
  reste: string;
  taille: TailleTexte | null;
}

const separeesEnCache = new Map<string, ClassesSeparees>();

/**
 * Retire la classe de taille d'une liste de classes et la rend à part.
 *
 * ⚠ ON LA RETIRE, ON NE SE CONTENTE PAS DE LA RECOUVRIR. Laissée en place,
 * elle poserait aussi un corps en `rem` : deux sources pour une même
 * propriété, et c'est l'ordre de fusion des styles qui trancherait.
 *
 * S'il en reste plusieurs (un appelant qui n'est pas passé par `fusionner`),
 * la dernière gagne, comme l'appelant l'a écrit.
 */
export function separerTaille(classes: string): ClassesSeparees {
  const connu = separeesEnCache.get(classes);
  if (connu) return connu;
  let taille: TailleTexte | null = null;
  const gardees: string[] = [];
  for (const c of classes.split(/\s+/)) {
    if (!c) continue;
    const t = tailleDeClasse(c);
    if (t) taille = t;
    else gardees.push(c);
  }
  const separees: ClassesSeparees = { reste: gardees.join(" "), taille };
  // Les chaînes sont celles du code, en nombre fini ; la borne n'est qu'une
  // ceinture contre une classe fabriquée à la volée.
  if (separeesEnCache.size > 2000) separeesEnCache.clear();
  separeesEnCache.set(classes, separees);
  return separees;
}
