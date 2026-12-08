/**
 * Le rapport financier VENTILÉ par entrepôt, caisse comprise.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LES HUIT ONGLETS SE FILTRENT PAR DÉPÔT ; AUCUN N'EN REND PLUSIEURS.     │
 * │                                                                          │
 * │ Comparer deux boutiques demandait de changer le filtre, de relever les  │
 * │ chiffres à la main et de les additionner soi-même - avec le risque      │
 * │ d'additionner deux devises. C'est T6 du retour de test.                  │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ IL EXIGE LE RÉSEAU, comme les huit onglets et pour la même raison : ses
 * agrégats viennent du serveur, dont les définitions sont subtiles (périmètre
 * par rôle, caisse DÉRIVÉE par trois chemins, conversions au taux figé). Les
 * recalculer ici donnerait deux chiffres pour le même établissement.
 *
 * ⚠ AUCUN PÉRIMÈTRE VOLONTAIRE N'EST ENVOYÉ, et son absence est le propos : la
 * rubrique REND une ligne par dépôt. Envoyer `warehouse=` reviendrait à n'en
 * regarder qu'un, c'est-à-dire ce qu'on vient de remplacer. Le périmètre du
 * RÔLE, lui, s'applique toujours - c'est le serveur qui borne.
 */
import { api } from "@/api/client";

import { deviseOuPrincipale } from "./devise-principale";
import { CHEMIN_RAPPORT_ENTREPOTS } from "./rapports";

export interface LigneEntrepot {
  id: string;
  nom: string;
  code: string;
  /** Ventes FACTURÉES, taxe comprise. */
  ventes: number;
  nbVentes: number;
  /**
   * Bénéfice BRUT : CA hors taxe après retours, moins le coût des articles
   * vendus. Une dépense ne le touche jamais. `null` : un serveur antérieur
   * ne le rend pas, et l'écran écrit « - » plutôt qu'un zéro.
   */
  brut: number | null;
  /** Charges PAYÉES sur la période, dans cet entrepôt. `null` : non calculé. */
  charges: number | null;
  /** Bénéfice net = brut − charges. `null` : non calculé (voir le motif). */
  net: number | null;
  caisseEntrees: number;
  caisseSorties: number;
  caisseNette: number;
  valeurStock: number;
}

export interface RapportEntrepots {
  devise: string;
  debut: string;
  fin: string;
  lignes: LigneEntrepot[];
  total: Omit<LigneEntrepot, "id" | "nom" | "code">;
  /**
   * Ce que le total porte et qu'aucun entrepôt ne porte (vente ancienne,
   * charge d'établissement payée hors de tout tiroir), en LIGNE du tableau :
   * chaque colonne retombe ainsi sur son total, sans phrase à lire. `null`
   * quand tout est réparti.
   */
  sansEntrepot: LigneEntrepot | null;
  /**
   * Pourquoi le net n'est pas calculé (filtre utilisateur, rôle borné à ses
   * propres ventes). `null` : il l'est.
   */
  motifNet: string | null;
}

const nb = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/**
 * `total - Σ lignes`, AU CENTIME : une soustraction de flottants laisse un
 * reste de l'ordre de 1e-11, et l'écran écrirait une ligne « Sans entrepôt » à
 * zéro sous un rapport équilibré. Miroir de `frontend/lib/reports/par-entrepot.ts`.
 */
export function ecartHorsEntrepot(total: number, lignes: readonly number[]): number {
  const c = (v: number) => (Number.isFinite(v) ? Math.round(v * 100) : 0);
  return (c(total) - lignes.reduce((s, v) => s + c(v), 0)) / 100;
}

/** L'identifiant de la ligne « Sans entrepôt » : aucun entrepôt ne le porte. */
export const ID_SANS_ENTREPOT = "sans-entrepot";

/**
 * La ligne « Sans entrepôt » : l'écart de chaque colonne entre le total et la
 * somme des entrepôts, ou `null` quand toutes retombent déjà sur leur total.
 * Une colonne inconnue (`null`) le reste.
 */
export function ligneSansEntrepot(
  total: RapportEntrepots["total"],
  lignes: readonly LigneEntrepot[],
): LigneEntrepot | null {
  const ecart = (choix: (l: RapportEntrepots["total"]) => number) =>
    ecartHorsEntrepot(choix(total), lignes.map(choix));
  const ecartConnu = (choix: (l: RapportEntrepots["total"]) => number | null) =>
    choix(total) === null ? null : ecartHorsEntrepot(choix(total) ?? 0, lignes.map((l) => choix(l) ?? 0));
  const r: LigneEntrepot = {
    id: ID_SANS_ENTREPOT,
    nom: "Sans entrepôt",
    code: "",
    ventes: ecart((l) => l.ventes),
    nbVentes: ecart((l) => l.nbVentes),
    brut: ecartConnu((l) => l.brut),
    charges: ecartConnu((l) => l.charges),
    net: ecartConnu((l) => l.net),
    caisseEntrees: ecart((l) => l.caisseEntrees),
    caisseSorties: ecart((l) => l.caisseSorties),
    caisseNette: ecart((l) => l.caisseNette),
    valeurStock: ecart((l) => l.valeurStock),
  };
  const montants = [r.ventes, r.brut, r.charges, r.net, r.caisseNette, r.valeurStock];
  return montants.some((v) => v !== null && v !== 0) ? r : null;
}

/** Un montant qui peut manquer : `null` ne se lit jamais comme zéro. */
const ouNul = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Les trois chiffres du bénéfice d'une ligne.
 *
 * ⚠ `expenses_total` et `result` restent servis pour les terminaux antérieurs,
 * et valent désormais les CHARGES et le NET : ils ne se relisent pas comme
 * « toutes les dépenses » ni comme « ventes moins dépenses ». Sans
 * `gross_profit`, le serveur est antérieur : brut et net sont inconnus.
 */
function benefice(r: Record<string, unknown>, motif: string | null) {
  const brut = ouNul(r.gross_profit);
  if (brut === null) return { brut: null, charges: null, net: null };
  return {
    brut,
    charges: motif ? null : ouNul(r.charges_total),
    net: motif ? null : ouNul(r.net_profit),
  };
}

function ligne(r: Record<string, unknown>, motif: string | null): LigneEntrepot {
  return {
    id: String(r.warehouse_id ?? ""),
    nom: String(r.warehouse_name ?? ""),
    code: String(r.warehouse_code ?? ""),
    ventes: nb(r.sales_total),
    nbVentes: nb(r.sales_count),
    ...benefice(r, motif),
    caisseEntrees: nb(r.cash_in),
    caisseSorties: nb(r.cash_out),
    caisseNette: nb(r.cash_net),
    valeurStock: nb(r.stock_value),
  };
}

export async function chargerRapportEntrepots(ctx: {
  organisation: string;
  debut: string;
  fin: string;
}): Promise<RapportEntrepots> {
  const q = new URLSearchParams({ date_from: ctx.debut, date_to: ctx.fin });
  const d = await api.get<Record<string, unknown>>(
    `/reports/statistics/${CHEMIN_RAPPORT_ENTREPOTS}/?${q.toString()}`,
    { headers: { "X-Organization-ID": ctx.organisation } }
  );

  const t = (d.total ?? {}) as Record<string, unknown>;
  const motifNet =
    typeof t.net_profit_unavailable_reason === "string" && t.net_profit_unavailable_reason
      ? t.net_profit_unavailable_reason
      : null;
  const brutes = Array.isArray(d.warehouses) ? (d.warehouses as Record<string, unknown>[]) : [];
  const lignes = brutes.map((r) => ligne(r, motifNet));
  const periode = (d.period ?? {}) as Record<string, unknown>;

  const total: RapportEntrepots["total"] = {
    ventes: nb(t.sales_total),
    nbVentes: nb(t.sales_count),
    ...benefice(t, motifNet),
    caisseEntrees: nb(t.cash_in),
    caisseSorties: nb(t.cash_out),
    caisseNette: nb(t.cash_net),
    valeurStock: nb(t.stock_value),
  };

  return {
    // ⚠ JAMAIS `String(x ?? "")` : une devise vide rend un montant SANS
    // symbole, en silence, dans une application où le même chiffre vaut soit
    // trois dollars soit trois francs. Le serveur nomme toujours sa devise ;
    // le repli est la principale de l'établissement, jamais le vide.
    devise: deviseOuPrincipale(
      typeof d.currency === "string" ? d.currency : null
    ),
    debut: String(periode.start ?? ctx.debut),
    fin: String(periode.end ?? ctx.fin),
    lignes,
    total,
    sansEntrepot: ligneSansEntrepot(total, lignes),
    motifNet,
  };
}
