/**
 * Les trois gestes de l'écran Péremptions, mis en file HORS LIGNE.
 *
 * - retirer un lot : un `stock_movement.create` de type `expired` qui DÉSIGNE
 *   son lot (le serveur le prend exactement) ;
 * - renseigner les dates : `stock_batch.date`, aucun stock ne bouge ;
 * - corriger un lot : `stock_batch.correct`, aucun stock ne bouge.
 *
 * Les corps vivent dans le module pur `corps-lots.ts` ; ce fichier importe
 * `@/sync`, qui ouvre la base au chargement.
 *
 * ⚠ Les tables tirées ne sont écrites que par le tirage : tant qu'un geste
 * attend son envoi, le lot reste affiché tel quel. L'écran ferme alors ses
 * gestes sur ce lot (`gestesEnFile`), sans quoi un magasinier impatient le
 * retirerait deux fois, et la seconde partirait en quarantaine.
 */
import * as Crypto from "expo-crypto";

import { enAttenteParType, enqueue } from "@/sync";
import { attentesPar, type Attentes } from "@/features/sync/attente";

import { creerMouvement } from "./actes";
import { corpsCorrection, corpsDatation, type CibleDatation, type Correction, type LigneDeDatation } from "./corps-lots";

export interface LotARetirer {
  id: string;
  produitId: string;
  variantId: string | null;
  entrepotId: string;
}

export function retirerLot(lot: LotARetirer, quantite: number, notes: string): Promise<string> {
  return creerMouvement({
    produit: lot.produitId,
    entrepot: lot.entrepotId,
    type: "expired",
    quantite,
    lot: lot.id,
    variante: lot.variantId,
    notes: notes.trim() || "Retrait d'un lot périmé",
  });
}

export async function daterMarchandise(cible: CibleDatation, lignes: LigneDeDatation[]): Promise<string> {
  const id = Crypto.randomUUID();
  await enqueue(id, "stock_batch.date", { id, ...corpsDatation(cible, lignes) });
  return id;
}

export async function corrigerLot(lotId: string, correction: Correction): Promise<string> {
  const id = Crypto.randomUUID();
  // ⚠ L'identifiant de l'ACTE n'est pas celui du lot : `payload.id` désigne
  // le lot, comme pour toute modification du journal.
  await enqueue(id, "stock_batch.correct", corpsCorrection(lotId, correction));
  return id;
}

/** La clé d'une part sans date : un article, une variante, un entrepôt. */
export function clePart(c: CibleDatation): string {
  return `${c.produitId}|${c.variantId ?? ""}|${c.entrepotId}`;
}

/** Les gestes encore en file, par lot et par part sans date. */
export async function gestesEnFile(): Promise<{ lots: Attentes; parts: Attentes }> {
  const [retraits, corrections, datations] = await Promise.all([
    enAttenteParType<{ batch?: string }>("stock_movement.create", { avecBloquees: true }),
    enAttenteParType<{ id?: string }>("stock_batch.correct", { avecBloquees: true }),
    enAttenteParType<{ product?: string; variant?: string | null; warehouse?: string }>(
      "stock_batch.date",
      { avecBloquees: true }
    ),
  ]);
  return {
    lots: attentesPar([
      ...retraits.map((o) => ({ id: o.payload.batch, envoi: o.envoi })),
      ...corrections.map((o) => ({ id: o.payload.id, envoi: o.envoi })),
    ]),
    parts: attentesPar(
      datations.map((o) => ({
        id:
          o.payload.product && o.payload.warehouse
            ? clePart({
                produitId: o.payload.product,
                variantId: o.payload.variant ?? null,
                entrepotId: o.payload.warehouse,
              })
            : null,
        envoi: o.envoi,
      }))
    ),
  };
}
