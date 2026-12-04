/**
 * Les quatre rapports de caisse. Miroir de
 * `app/dashboard/cashbook/reports/page.tsx`.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ ILS EXIGENT LE RÉSEAU, ET C'EST DÉLIBÉRÉ.                               │
 * │                                                                          │
 * │ Le solde d'OUVERTURE d'une période se relève sur tout l'historique des   │
 * │ mouvements, que le terminal ne détient pas : il tire une fenêtre         │
 * │ récente. Le recalculer localement donnerait deux chiffres pour le même   │
 * │ tiroir, et le marchand n'aurait aucun moyen de savoir lequel a raison -  │
 * │ le lot 5bis a montré ce que ça coûte. Ce qui doit marcher hors ligne,    │
 * │ c'est VENDRE, ENCAISSER et CLÔTURER ; un rapport de caisse est un outil  │
 * │ d'analyse. L'écran le DIT quand il n'y a pas de réseau, plutôt que       │
 * │ d'afficher un tableau vide, qui se lirait comme « rien à signaler ».     │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ Ce module ne fait que RÉÉTIQUETER. Aucune somme n'y est refaite : une
 * addition écrite ici serait exactement la divergence qu'il existe pour
 * empêcher. C'est la règle déjà posée sur `data/rapports.ts`.
 */
import { api } from "@/api/client";
import {
  cellulesDuMouvement,
  devisesDuRapport,
  type BilanCaisse,
  type MontantsParDevise,
  type PeriodePivotee,
  type SoldesDeDevise,
  type TriDuBilan,
} from "@/features/caisse/rapport-caisse";

export type PorteeRapportCaisse = "daily" | "monthly" | "annual" | "custom";

/** Les quatre portées, dans les mots du back-office. */
export const PORTEES_CAISSE: { valeur: PorteeRapportCaisse; label: string }[] = [
  { valeur: "daily", label: "Jour" },
  { valeur: "monthly", label: "Mois" },
  { valeur: "annual", label: "Année" },
  { valeur: "custom", label: "Période" },
];

export const TITRES_CAISSE: Record<PorteeRapportCaisse, string> = {
  daily: "Rapport journalier de caisse",
  monthly: "Rapport mensuel de caisse",
  annual: "Rapport annuel de caisse",
  custom: "Rapport de caisse personnalisé",
};

/** Une ligne du tableau par devise : c'est la SEULE lecture de solde qui vaille. */
export interface LigneDevise {
  devise: string;
  ouverture: number;
  entrees: number;
  sorties: number;
  net: number;
  cloture: number;
}

export interface MouvementRapport {
  id: string;
  reference: string;
  type: string;
  entree: boolean;
  description: string;
  date: string;
  /**
   * Ses cellules d'argent : seules celles de SA devise sont remplies, et son
   * solde est le solde COURANT que le serveur a calculé sur la journée entière.
   */
  cellules: MontantsParDevise;
}

export interface RapportCaisse {
  /** Ce que la fenêtre recouvre, en toutes lettres. */
  libelle: string;
  /** Les devises du rapport, une colonne chacune : la principale en tête. */
  devises: string[];
  /** Les soldes par devise, tels que le serveur les rend. */
  soldes: SoldesDeDevise[];
  parDevise: LigneDevise[];
  /**
   * Le détail par jour (ou par mois), DÉJÀ pivoté par le serveur : chaque
   * devise sur chaque période, son solde reporté. Vide sur le journalier,
   * qui n'a pas de découpage temporel.
   */
  periodes: PeriodePivotee[];
  /** L'intitulé de la colonne du détail : « Date » ou « Mois ». */
  libellePeriode: string;
  /** Les mouvements de la journée. Vide hors journalier. */
  mouvements: MouvementRapport[];
  /** Le total des mouvements de la journée, jamais la page chargée. */
  nombreMouvements: number;
  nombre: number;
}

const nb = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

interface BrutDevise {
  currency: string;
  opening_balance: string;
  total_in: string;
  total_out: string;
  net: string;
  closing_balance: string;
}
interface BrutMouvement {
  id: string;
  reference: string;
  movement_type: string;
  direction: string;
  description: string;
  amount: string;
  currency: string;
  balance_after: string;
  /**
   * Le solde de SA devise après ce mouvement, calculé par le serveur sur la
   * journée entière (`soldes.soldes_courants`). Absent d'un serveur antérieur :
   * on retombe alors sur `balance_after`, le solde stocké.
   */
  running_balance?: string | null;
  movement_date: string;
}
interface BrutRapport {
  currencies?: string[];
  by_currency?: BrutDevise[];
  periods?: PeriodePivotee[];
  count?: number;
  movements?: { results: BrutMouvement[]; count: number };
}

const devises = (l: BrutDevise[] = []): LigneDevise[] =>
  l.map((r) => ({
    devise: r.currency,
    ouverture: nb(r.opening_balance),
    entrees: nb(r.total_in),
    sorties: nb(r.total_out),
    net: nb(r.net),
    cloture: nb(r.closing_balance),
  }));

/** Les paramètres de requête d'une portée. Ils servent AUSSI au document. */
export interface FenetreCaisse {
  portee: PorteeRapportCaisse;
  /** « AAAA-MM-JJ », portée `daily`. */
  jour?: string;
  annee?: number;
  mois?: number;
  debut?: string;
  fin?: string;
}

/**
 * Ce que la fenêtre envoie au serveur.
 *
 * ⚠ Une seule construction pour la LECTURE et pour le DOCUMENT : deux
 * constructions séparées finiraient par décrire deux périmètres, et le fichier
 * ne couvrirait plus l'écran qui l'a déclenché.
 */
export function parametresFenetre(f: FenetreCaisse): Record<string, string | undefined> {
  switch (f.portee) {
    case "daily":
      return { date: f.jour };
    case "monthly":
      return {
        year: f.annee ? String(f.annee) : undefined,
        month: f.mois ? String(f.mois) : undefined,
      };
    case "annual":
      return { year: f.annee ? String(f.annee) : undefined };
    default:
      return { date_from: f.debut, date_to: f.fin };
  }
}

const CHEMINS: Record<PorteeRapportCaisse, string> = {
  daily: "daily-report",
  monthly: "monthly-report",
  annual: "annual-report",
  custom: "custom-report",
};

/** La requête d'une fenêtre, paramètres vides retirés. */
function requeteDe(params: Record<string, string | undefined>): string {
  const requete = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`)
    .join("&");
  return requete ? `?${requete}` : "";
}

/**
 * Le rapport d'une fenêtre.
 *
 * `principale` ne sert qu'au rapport vide d'un serveur antérieur, qui ne
 * nommait pas ses devises : un rapport compte toujours dans au moins une.
 */
export async function chargerRapportCaisse(
  f: FenetreCaisse,
  libelle: string,
  principale: string
): Promise<RapportCaisse> {
  const brut = await api.get<BrutRapport>(
    `/cash-movements/${CHEMINS[f.portee]}/${requeteDe(parametresFenetre(f))}`
  );

  return {
    libelle,
    devises: devisesDuRapport(brut, principale),
    soldes: brut.by_currency ?? [],
    parDevise: devises(brut.by_currency),
    periodes: brut.periods ?? [],
    libellePeriode: f.portee === "annual" ? "Mois" : "Date",
    mouvements: (brut.movements?.results ?? []).map((m) => ({
      id: m.id,
      reference: m.reference,
      type: m.movement_type,
      entree: m.direction === "in",
      description: m.description,
      date: m.movement_date,
      // ⚠ Le solde COURANT, et non le `balance_after` stocké : celui-ci est
      // faux après un mouvement rejoué hors ligne (il porte l'heure du geste),
      // après une annulation, et pour un rôle qui ne voit pas tous les dépôts.
      cellules: cellulesDuMouvement(m),
    })),
    nombreMouvements: nb(brut.movements?.count),
    nombre: nb(brut.count ?? brut.movements?.count),
  };
}

/**
 * Le bilan de caisse (Actif, Passif, Synthèse) d'un mois, d'une année ou
 * d'une période, dans le tri choisi.
 *
 * ⚠ Rien n'est réétiqueté ici : le serveur rend ses lignes DÉJÀ classées,
 * triées, comptées et converties, et la feuille les pose telles quelles. Le
 * document téléchargé lit exactement les mêmes.
 */
export async function chargerBilanCaisse(
  f: FenetreCaisse,
  tri: TriDuBilan
): Promise<BilanCaisse> {
  return api.get<BilanCaisse>(
    `/cash-movements/bilan/${requeteDe({ scope: f.portee, ...parametresFenetre(f), tri })}`
  );
}
