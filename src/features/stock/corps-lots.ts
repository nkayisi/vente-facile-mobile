/**
 * Les corps des deux actes de lots, PURS : ce sont ceux des serializers du
 * back-office (`apps.inventory.gestes_lots`), sans dialecte intermédiaire.
 *
 * - `stock_batch.date` : `{product, variant?, warehouse, lignes: [{expiry_date,
 *   quantity, batch_number?}]}` ;
 * - `stock_batch.correct` : `{id, expiry_date?, batch_number?, motif?}`. Une clé
 *   ABSENTE laisse le champ tel quel ; une date `null` le rend « sans date ».
 *
 * Les quantités voyagent en CHAÎNES, et à trois décimales au plus.
 */

export interface LigneDeDatation {
  /** « AAAA-MM-JJ ». */
  peremption: string;
  quantite: number;
  numero?: string;
}

export interface CibleDatation {
  produitId: string;
  variantId: string | null;
  entrepotId: string;
}

const quantite = (n: number) => String(Math.round(n * 1000) / 1000);

export function corpsDatation(cible: CibleDatation, lignes: LigneDeDatation[]): Record<string, unknown> {
  return {
    product: cible.produitId,
    ...(cible.variantId ? { variant: cible.variantId } : {}),
    warehouse: cible.entrepotId,
    lignes: lignes.map((l) => ({
      expiry_date: l.peremption,
      quantity: quantite(l.quantite),
      ...(l.numero?.trim() ? { batch_number: l.numero.trim() } : {}),
    })),
  };
}

export interface Correction {
  /** Absent : on ne touche pas à la date. `null` : le lot redevient sans date. */
  peremption?: string | null;
  numero?: string;
  motif?: string;
}

export function corpsCorrection(lotId: string, c: Correction): Record<string, unknown> {
  return {
    id: lotId,
    ...(c.peremption !== undefined ? { expiry_date: c.peremption } : {}),
    ...(c.numero?.trim() ? { batch_number: c.numero.trim() } : {}),
    ...(c.motif?.trim() ? { motif: c.motif.trim() } : {}),
  };
}
