/**
 * Les rapports de caisse mis en lignes pour l'écran : leurs tableaux à une
 * colonne par devise, et le « Bilan de caisse » (Actif, Passif, Synthèse).
 * Miroir de `frontend/lib/cashbook/rapport-caisse.ts`, éprouvé sur les MÊMES
 * cas : changer une règle d'un seul côté fait tomber l'un des deux jeux.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ RIEN N'EST CALCULÉ ICI.                                                  │
 * │                                                                          │
 * │ Le serveur rend le bilan DÉJÀ classé, trié, compté et converti           │
 * │ (`/cash-movements/bilan/`) : la feuille ne fait que placer ses cellules. │
 * │ Une addition écrite ici serait un second calcul de solde, c'est-à-dire   │
 * │ un second chiffre pour le même tiroir - et le document téléchargé ne     │
 * │ dirait plus la même chose que la feuille qui l'a déclenché.              │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * Le bilan s'ajoute aux quatre rapports (jour, mois, année, période), sur le
 * mois, l'année et la période seulement.
 *
 * Module PUR : il ne connaît ni React ni la base, et Jest l'éprouve.
 */

/** Les trois vues du bilan, dans l'ordre de la feuille et du menu Exporter. */
export const VUES_BILAN = [
  { valeur: "actif", label: "Actif", titre: "Actif de caisse" },
  { valeur: "passif", label: "Passif", titre: "Passif de caisse" },
  { valeur: "synthese", label: "Synthèse", titre: "Synthèse de caisse" },
] as const;

export type VueBilan = (typeof VUES_BILAN)[number]["valeur"];

export function estVueBilan(valeur: unknown): valeur is VueBilan {
  return VUES_BILAN.some((v) => v.valeur === valeur);
}

/** Le titre d'une vue, celui de son document. */
export function titreDeVue(vue: VueBilan): string {
  return VUES_BILAN.find((v) => v.valeur === vue)?.titre ?? "Bilan de caisse";
}

/** Ce que dit chaque vue, sous le sélecteur. */
export const AIDE_DE_VUE: Record<VueBilan, string> = {
  actif: "Ce qui est entré dans la caisse, par motif.",
  passif: "Ce qui est sorti de la caisse, par motif.",
  synthese:
    "Le report à nouveau, les entrées et les sorties par motif, le solde de la période et le solde de fin.",
};

/**
 * Les tris du bilan, ceux du serveur (`apps/cashbook/bilan.py::TRIS`), dans le
 * même ordre. « Autres entrées » et « Autres sorties » restent toujours en
 * dernier, quel que soit le tri : c'est le serveur qui les y tient.
 */
export const TRIS_BILAN = [
  { valeur: "alpha", label: "Ordre alphabétique" },
  { valeur: "montant_desc", label: "Montant décroissant" },
  { valeur: "montant_asc", label: "Montant croissant" },
  { valeur: "comptoir", label: "Comptoir d'abord" },
  { valeur: "nombre", label: "Nombre de mouvements" },
] as const;

export type TriDuBilan = (typeof TRIS_BILAN)[number]["valeur"];

export const TRI_PAR_DEFAUT: TriDuBilan = "alpha";

export function estTriDuBilan(valeur: unknown): valeur is TriDuBilan {
  return TRIS_BILAN.some((t) => t.valeur === valeur);
}

/** Les portées qui proposent le bilan : il ne se tire pas sur une journée. */
export const PORTEES_DU_BILAN = ["monthly", "annual", "custom"] as const;

export function porteeAvecBilan(portee: string): boolean {
  return (PORTEES_DU_BILAN as readonly string[]).includes(portee);
}

/**
 * Le style d'une ligne : celui des documents (`style_field`).
 *
 * Il n'y a pas d'intertitre : l'Actif et le Passif sont une liste de motifs à
 * plat, suivie d'un seul total. Une catégorie « Les entrées » ou « Apport en
 * capital » regrouperait des motifs pour les sous-totaliser, et l'utilisateur
 * ne veut ni l'une ni les autres.
 */
export type StyleDeLigne = "line" | "detail" | "total" | "grand_total";

/** Une ligne d'une vue du bilan, telle que le serveur la rend. */
export interface RangDuBilan {
  key: string;
  label: string;
  style: StyleDeLigne;
  /** Par devise ; une valeur `null` laisse la cellule VIDE. */
  amounts: Record<string, string | null> | null;
  count: number | null;
  converted: string | null;
}

/** Le bilan d'une fenêtre, tel que `/cash-movements/bilan/` le rend. */
export interface BilanCaisse {
  scope: string;
  label: string;
  primary_currency: string;
  currencies: string[];
  converted_currency: string;
  /** La colonne convertie n'existe que dès deux devises. */
  show_converted: boolean;
  tri: TriDuBilan;
  tri_label: string;
  vues: Record<VueBilan, RangDuBilan[]>;
}

/**
 * Le relief d'une ligne dans `Tableau` : une sous-ligne, un total, le total
 * final. Une ligne ordinaire n'en a pas.
 *
 * ⚠ La sous-ligne (« Encaissé », « Dont monnaie rendue ») DOIT ressortir : sans
 * retrait, elle se lit comme une entrée de plus, et le lecteur additionne
 * « Ventes » et « Encaissé » - c'est-à-dire compte deux fois les mêmes ventes.
 */
export function accentDeLigne(
  style: StyleDeLigne
): "detail" | "total" | "grand_total" | undefined {
  return style === "line" ? undefined : style;
}

/**
 * Le texte d'une cellule d'argent : VIDE quand rien ne la concerne, jamais
 * « 0 » ni « - ». L'en-tête porte déjà la devise : la cellule ne la répète pas.
 */
export function texteDuMontant(
  valeur: string | null | undefined,
  devise: string,
  formater: (montant: string, devise: string) => string
): string {
  if (valeur === null || valeur === undefined || valeur === "") return "";
  return formater(valeur, devise);
}

/** Le nombre de mouvements d'une ligne : vide sur un solde. */
export function texteDuNombre(nombre: number | null | undefined): string {
  return nombre === null || nombre === undefined ? "" : String(nombre);
}

/**
 * Le ton d'un montant de ligne : vert à l'Actif, rouge au Passif, neutre sur
 * un solde, un total ou un zéro. Un montant négatif (la monnaie
 * rendue) reste dans le ton de sa rubrique : c'est son signe qui le dit.
 */
export function tonDuMontant(
  vue: VueBilan,
  style: StyleDeLigne,
  valeur: string | null | undefined
): "success" | "destructive" | null {
  if (style !== "line" || !valeur || Number(valeur) === 0) return null;
  if (vue === "actif") return "success";
  if (vue === "passif") return "destructive";
  return null;
}

// =============================================================================
// Les tableaux des quatre rapports : une colonne par devise
// =============================================================================

/** Une valeur de cellule : un montant, ou rien (la cellule reste VIDE). */
export type Valeur = string | number | null | undefined;

/**
 * Les cellules d'argent d'une ligne : `montants[devise][cle]`, où `cle` est
 * `in`, `out` ou `balance`.
 *
 * ⚠ AUCUNE COLONNE « DEVISE » ET AUCUNE SOMME ENTRE DEVISES : chaque monnaie
 * a ses colonnes, et une cellule qui ne la concerne pas reste VIDE, pas à
 * zéro. C'est la règle des documents, écran compris.
 */
export type MontantsParDevise = Record<string, Record<string, Valeur>>;

/** Les colonnes d'argent d'un rapport, répétées pour chaque devise. */
export const COLONNES_DE_CAISSE = [
  { cle: "in", intitule: "Entrées", ton: "entree" },
  { cle: "out", intitule: "Sorties", ton: "sortie" },
  { cle: "balance", intitule: "Solde", ton: null },
] as const;

/** L'en-tête d'une colonne d'argent : « Entrées USD ». */
export function enteteDeColonne(intitule: string, devise: string): string {
  return `${intitule} ${devise}`;
}

/** Une période du détail, telle que le serveur la rend (`periods`). */
export interface PeriodePivotee {
  key: string;
  label: string;
  by_currency: Record<string, { total_in: Valeur; total_out: Valeur; balance: Valeur }>;
}

/** Une quantité nulle se tait : la cellule d'une devise immobile reste vide. */
function siNonNul(v: Valeur): Valeur {
  if (v === null || v === undefined || v === "") return null;
  return Number(v) === 0 ? null : v;
}

/**
 * Les cellules d'une période (un jour, un mois) : les entrées et les sorties
 * de chaque devise, vides quand elle n'a pas bougé, et son SOLDE, toujours
 * écrit (il est reporté d'une période à l'autre par le serveur).
 */
export function cellulesDeLaPeriode(p: PeriodePivotee): MontantsParDevise {
  return Object.fromEntries(
    Object.entries(p.by_currency).map(([devise, c]) => [
      devise,
      { in: siNonNul(c.total_in), out: siNonNul(c.total_out), balance: c.balance },
    ])
  );
}

/** Un mouvement du journal du jour. */
export interface MouvementDuJournal {
  currency: string;
  direction: string;
  amount: string;
  running_balance?: string | null;
  balance_after?: string | null;
}

/**
 * Les cellules d'un mouvement du journal : seules celles de SA devise sont
 * remplies. Le solde est celui que le serveur a calculé sur la journée
 * entière (`running_balance`) ; `balance_after` n'est qu'un repli, pour un
 * serveur qui ne le rendrait pas.
 */
export function cellulesDuMouvement(m: MouvementDuJournal): MontantsParDevise {
  return {
    [m.currency]: {
      in: m.direction === "in" ? m.amount : null,
      out: m.direction === "out" ? m.amount : null,
      balance: m.running_balance ?? m.balance_after ?? null,
    },
  };
}

/**
 * Les devises d'un rapport : celles que le serveur nomme (`currencies`), ou, à
 * défaut, celles de son tableau de soldes. Jamais une liste vide : un rapport
 * vide compte dans la devise principale.
 */
export function devisesDuRapport(
  rapport: { currencies?: string[]; by_currency?: { currency: string }[] },
  principale: string
): string[] {
  if (rapport.currencies && rapport.currencies.length > 0) return rapport.currencies;
  const deSoldes = (rapport.by_currency ?? []).map((r) => r.currency);
  return deSoldes.length > 0 ? deSoldes : [principale];
}

/** Les soldes d'une devise, tels que le serveur les rend (`by_currency`). */
export interface SoldesDeDevise {
  currency: string;
  opening_balance: Valeur;
  total_in: Valeur;
  total_out: Valeur;
  net: Valeur;
  closing_balance: Valeur;
}

/** Une ligne du tableau « Soldes par devise » : un relevé, une colonne par devise. */
export interface LigneDeSoldes {
  cle: string;
  libelle: string;
  style: StyleDeLigne;
  montants: Record<string, Valeur>;
}

/**
 * Le tableau « Soldes par devise » de l'écran du terminal : ouverture,
 * entrées, sorties, solde de la période et clôture, UNE COLONNE PAR DEVISE.
 * Les montants sont ceux du serveur, jamais recomposés.
 */
export function lignesDesSoldes(parDevise: SoldesDeDevise[]): LigneDeSoldes[] {
  const ligne = (
    cle: string,
    libelle: string,
    style: StyleDeLigne,
    champ: Exclude<keyof SoldesDeDevise, "currency">
  ): LigneDeSoldes => ({
    cle,
    libelle,
    style,
    montants: Object.fromEntries(parDevise.map((r) => [r.currency, r[champ]])),
  });
  return [
    ligne("ouverture", "Ouverture", "line", "opening_balance"),
    ligne("entrees", "Entrées", "line", "total_in"),
    ligne("sorties", "Sorties", "line", "total_out"),
    ligne("net", "Solde de la période", "total", "net"),
    ligne("cloture", "Clôture", "grand_total", "closing_balance"),
  ];
}
