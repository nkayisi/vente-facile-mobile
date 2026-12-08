/**
 * La lecture du bénéfice, pour l'onglet « Bénéfices » du terminal.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UNE DÉPENSE NE TOUCHE JAMAIS LE BRUT, ET SEULE UNE CHARGE TOUCHE LE NET. │
 * │                                                                          │
 * │ Le calcul vit au serveur (`apps/reports/benefice.py`) : ce module ne     │
 * │ refait AUCUNE addition. Il décide seulement ce qu'on montre : le net, ou │
 * │ la raison pour laquelle il n'est pas calculé.                            │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * Miroir de `frontend/lib/reports/benefice.ts`, MÊMES cas de test : les deux
 * surfaces disent la même chose du même chiffre. Module PUR.
 */
type Nombre = string | number | null | undefined;

/** Ce que `profit_margins` rend, tel que le terminal le lit. */
export interface MargesLues {
  total_expenses?: Nombre;
  net_profit?: Nombre;
  net_margin_percentage?: Nombre;
  net_profit_unavailable_reason?: string | null;
  gross_margin_percentage?: Nombre;
  returns_count?: Nombre;
  returns_revenue?: Nombre;
  returns_cost_restocked?: Nombre;
  lines_without_cost?: Nombre;
  charges_etablissement_exclues?: boolean | null;
  charges_non_reparties?: Nombre;
}

export type EtatDuNet =
  | { calcule: true; net: number; marge: number | null; charges: number }
  | { calcule: false; motif: string };

function nombre(valeur: Nombre): number | null {
  if (valeur === null || valeur === undefined || valeur === "") return null;
  const n = Number(valeur);
  return Number.isFinite(n) ? n : null;
}

/** Le net, ou pourquoi il n'est pas calculé. Un motif l'emporte toujours. */
export function etatDuNet(pm: MargesLues): EtatDuNet {
  const net = nombre(pm.net_profit);
  if (pm.net_profit_unavailable_reason || net === null) {
    return {
      calcule: false,
      motif:
        pm.net_profit_unavailable_reason ??
        "Le bénéfice net n'est pas calculé sur ce périmètre.",
    };
  }
  return {
    calcule: true,
    net,
    marge: nombre(pm.net_margin_percentage),
    charges: nombre(pm.total_expenses) ?? 0,
  };
}

/** La marge brute, ou `null` quand il n'y a pas de CA à rapporter. */
export function margeBrute(pm: MargesLues): number | null {
  return nombre(pm.gross_margin_percentage);
}
