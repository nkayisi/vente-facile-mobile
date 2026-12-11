/**
 * La disponibilité d'un article dans un entrepôt, lue dans la base locale.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UN ARTICLE N'EST DISPONIBLE QUE LÀ OÙ ON L'A RENDU DISPONIBLE.          │
 * │                                                                          │
 * │ Avec ou sans stock : c'est une ligne de `product_availabilities`, tirée  │
 * │ du serveur (une ligne retirée descend en pierre tombale et s'efface).    │
 * │ C'est la règle du serveur (`apps/inventory/assortiment.py`), dont ce     │
 * │ module est le miroir en lecture.                                         │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ LA RÈGLE NE S'APPLIQUE QU'UNE FOIS LA TABLE TIRÉE EN ENTIER.
 *
 * Au premier lancement de ce binaire, la table est vide le temps du premier
 * tirage : l'appliquer tout de suite viderait le comptoir et toutes les
 * listes, et le caissier croirait son catalogue perdu. Tant qu'elle n'est pas
 * complète, les lecteurs gardent leur ancienne condition (`assortimentTire`
 * faux). Le point de reprise de la table le dit, sans réglage de plus : il
 * part avec la purge d'un compte, comme la table elle-même.
 */
import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db/client";
import { productAvailabilities, stocks } from "@/db/schema";

import type { CorpsRendreDisponible } from "@/features/inventaire/disponibilite-en-file";
import {
  gestesDeLEntrepot,
  type CorpsRetirer,
  type GestesDeLEntrepot,
} from "@/features/inventaire/disponibilite-article";
import { enAttenteParType, type OperationEnAttente } from "@/sync";

import { assortimentTire } from "./assortiment-tire";
import { conditionDisponibleOuEnFile } from "./assortiment-regles";

export {
  conditionDisponible,
  conditionDisponibleOuEnFile,
  conditionLigneDisponible,
  estTiree,
} from "./assortiment-regles";

export {
  assortimentTire,
  oublierAssortimentTire,
  TABLE_ASSORTIMENT,
  useAssortimentTire,
} from "./assortiment-tire";

/** Les articles de `ids` qui ne sont PAS disponibles dans `entrepot`. */
export async function indisponiblesDans(
  ids: readonly string[],
  entrepot: string
): Promise<Set<string>> {
  if (ids.length === 0 || !(await assortimentTire())) return new Set();
  const lignes = await db
    .select({ id: productAvailabilities.productId })
    .from(productAvailabilities)
    .where(
      and(
        inArray(productAvailabilities.productId, [...ids]),
        eq(productAvailabilities.warehouseId, entrepot),
        eq(productAvailabilities.isDeleted, false)
      )
    );
  const disponibles = new Set(lignes.map((l) => l.id));
  return new Set(ids.filter((id) => !disponibles.has(id)));
}

/** Les gestes encore en file sur `entrepot` (bloqués compris), le dernier l'emportant. */
export async function gestesEnFile(entrepot: string): Promise<GestesDeLEntrepot> {
  const [ajouts, retraits] = await Promise.all([
    enAttenteParType<CorpsRendreDisponible>("product.make_available", { avecBloquees: true }),
    enAttenteParType<CorpsRetirer>("product.withdraw", { avecBloquees: true }),
  ]);
  return gestesDeLEntrepot(entrepot, ajouts, retraits);
}

/**
 * La condition « disponible dans cet entrepôt » d'une recherche de saisie,
 * gestes en file compris ; `undefined` tant que la table n'est pas tirée en
 * entier (elle viderait les feuilles au premier tirage), ou sans entrepôt.
 */
export async function borneDisponible(entrepot: string | null) {
  if (!entrepot || !(await assortimentTire())) return undefined;
  const { ajoutes, retires } = await gestesEnFile(entrepot);
  return conditionDisponibleOuEnFile(entrepot, ajoutes, retires);
}

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE COMPTOIR EST PLUS PRUDENT QU'UNE SAISIE.                              │
 * │                                                                          │
 * │ Il ne compte pas un AJOUT en file (une vente partie seule serait         │
 * │ refusée, ticket remis), et il compte TOUT retrait en file, quel qu'en    │
 * │ soit l'ordre : le serveur l'appliquera avant la vente qui suit.          │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
export async function borneComptoir(entrepot: string) {
  if (!(await assortimentTire())) return undefined;
  const { avecRetrait } = await gestesEnFile(entrepot);
  return conditionDisponibleOuEnFile(entrepot, [], [...avecRetrait]);
}

/** Les articles de `ids` que le comptoir ne vend pas dans `entrepot` (retraits en file compris). */
export async function indisponiblesAuComptoir(
  ids: readonly string[],
  entrepot: string
): Promise<Set<string>> {
  if (ids.length === 0 || !(await assortimentTire())) return new Set();
  const [table, { avecRetrait }] = await Promise.all([
    indisponiblesDans(ids, entrepot),
    gestesEnFile(entrepot),
  ]);
  for (const id of ids) if (avecRetrait.has(id)) table.add(id);
  return table;
}

/** Ce que la section « Disponibilité » d'une fiche article lit en base. */
export interface DonneesDisponibiliteArticle {
  disponibles: Set<string>;
  stocks: Map<string, { quantite: number; reserve: number }>;
  ajouts: OperationEnAttente<CorpsRendreDisponible>[];
  retraits: OperationEnAttente<CorpsRetirer>[];
}

/**
 * La disponibilité d'un article, avant mise en forme ; `null` tant que la
 * table n'est pas tirée en entier (la section se tait plutôt que d'annoncer
 * « disponible nulle part » sur une table vide).
 */
export async function lireDisponibiliteArticle(
  produit: string
): Promise<DonneesDisponibiliteArticle | null> {
  if (!(await assortimentTire())) return null;
  const [lignes, rayons, ajouts, retraits] = await Promise.all([
    db
      .select({ entrepot: productAvailabilities.warehouseId })
      .from(productAvailabilities)
      .where(
        and(
          eq(productAvailabilities.productId, produit),
          eq(productAvailabilities.isDeleted, false)
        )
      ),
    db
      .select({
        entrepot: stocks.warehouseId,
        quantite: stocks.quantity,
        reserve: stocks.reservedQuantity,
      })
      .from(stocks)
      .where(eq(stocks.productId, produit)),
    enAttenteParType<CorpsRendreDisponible>("product.make_available", { avecBloquees: true }),
    enAttenteParType<CorpsRetirer>("product.withdraw", { avecBloquees: true }),
  ]);
  // Plusieurs lignes par entrepôt (variantes, emplacements) : on SOMME, le
  // serveur refusant le retrait dès qu'une seule n'est pas vide.
  const parEntrepot = new Map<string, { quantite: number; reserve: number }>();
  for (const r of rayons) {
    const avant = parEntrepot.get(r.entrepot) ?? { quantite: 0, reserve: 0 };
    parEntrepot.set(r.entrepot, {
      quantite: avant.quantite + Math.abs(Number(r.quantite) || 0),
      reserve: avant.reserve + Math.abs(Number(r.reserve) || 0),
    });
  }
  return {
    disponibles: new Set(lignes.map((l) => l.entrepot)),
    stocks: parEntrepot,
    ajouts,
    retraits,
  };
}
