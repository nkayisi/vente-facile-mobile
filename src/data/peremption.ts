/**
 * Les lots et leurs dates de péremption, lus HORS LIGNE.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ SEUL LECTEUR DE `stock_batches`, et un garde-fou de doctrine le tient.  │
 * │                                                                          │
 * │ La date d'un lot est rangée en minuit UTC : la lire ailleurs, c'est      │
 * │ risquer `new Date(...)` en heure locale et un lot périmé un jour trop    │
 * │ tôt ou trop tard. Toutes les comparaisons passent par                    │
 * │ `data/peremption-regles.ts`.                                             │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * Ce que le serveur appelle la part « sans date » d'un article périssable est
 * son stock MOINS ses lots datés : elle comprend le stock qu'aucun lot ne
 * couvre et les lots sans date. On la calcule ici de la même façon.
 *
 * ⚠ La table se lit telle que le dernier tirage l'a laissée : un acte en file
 * (retrait, vente) ne l'a pas encore écrite. C'est la doctrine des tables
 * tirées : seul le tirage les écrit.
 */
import { and, asc, eq, isNotNull, isNull, like, lt, or, sql, type SQL } from "drizzle-orm";
import { formatUnitQuantity, type EtatPeremption } from "@vente-facile/core";

import { db } from "@/db/client";
import { organizationSettings, products, stockBatches, stocks, units, warehouses } from "@/db/schema";
import { conditionEntrepot } from "@/data/perimetre-sql";
import type { PorteeEntrepot } from "@/features/perimetre/filtre-perimetre";

import {
  bornesPeremption,
  EPSILON_QUANTITE,
  etatDuLot,
  fenetreValable,
  jourDuLot,
} from "./peremption-regles";

const nb = (v: string | number | null | undefined): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** « Prévenir N jours avant », réglé par l'établissement. */
export async function fenetrePeremption(): Promise<number> {
  const [s] = await db
    .select({ jours: organizationSettings.expiryWarningDays })
    .from(organizationSettings)
    .limit(1);
  return fenetreValable(s?.jours);
}

export interface LotLocal {
  id: string;
  produitId: string;
  produit: string;
  sku: string | null;
  variantId: string | null;
  entrepotId: string;
  entrepot: string;
  entrepotActif: boolean;
  numero: string;
  quantite: number;
  /** « 240 bouteilles » */
  quantiteAffichee: string;
  /** Jour ISO, ou `null` pour un lot sans date. */
  peremption: string | null;
  etat: EtatPeremption;
}

export type OngletPeremption = "perime" | "bientot" | "sans_date" | "tous";

export interface FiltresLots extends PorteeEntrepot {
  onglet?: OngletPeremption;
  recherche?: string;
  produitId?: string;
  /** Un seul lot : le lien d'une alerte (`?lot=`). */
  lotId?: string;
  limite?: number;
}

/** La quantité d'un lot ne se compare qu'en nombre : elle est rangée en texte. */
const quantiteDuLot = sql`cast(${stockBatches.quantity} as real)`;

function conditionsLots(f: FiltresLots, maintenant: Date, fenetre: number): SQL[] {
  const { aujourdhui, finFenetre } = bornesPeremption(maintenant, fenetre);
  const conditions: (SQL | undefined)[] = [
    sql`${quantiteDuLot} > ${EPSILON_QUANTITE}`,
    conditionEntrepot(stockBatches.warehouseId, f),
    f.produitId ? eq(stockBatches.productId, f.produitId) : undefined,
    f.lotId ? eq(stockBatches.id, f.lotId) : undefined,
  ];
  const terme = (f.recherche ?? "").trim().toLowerCase();
  if (terme) {
    const motif = `%${terme}%`;
    conditions.push(
      or(
        like(sql`lower(${products.name})`, motif),
        like(sql`lower(${products.sku})`, motif),
        like(sql`lower(${stockBatches.batchNumber})`, motif)
      )
    );
  }
  switch (f.onglet) {
    case "perime":
      conditions.push(isNotNull(stockBatches.expiryDate), lt(stockBatches.expiryDate, new Date(aujourdhui)));
      break;
    case "bientot":
      conditions.push(
        isNotNull(stockBatches.expiryDate),
        sql`${stockBatches.expiryDate} >= ${aujourdhui}`,
        sql`${stockBatches.expiryDate} <= ${finFenetre}`
      );
      break;
    case "sans_date":
      conditions.push(isNull(stockBatches.expiryDate));
      break;
    default:
      break;
  }
  return conditions.filter((c): c is SQL => c !== undefined);
}

/** Les lots porteurs de marchandise, triés par date (la plus proche d'abord). */
export async function listeLots(
  f: FiltresLots = {},
  maintenant: Date = new Date()
): Promise<{ elements: LotLocal[]; total: number }> {
  const fenetre = await fenetrePeremption();
  const conditions = and(...conditionsLots(f, maintenant, fenetre));

  const lignes = await db
    .select({
      id: stockBatches.id,
      produitId: stockBatches.productId,
      produit: products.name,
      sku: products.sku,
      variantId: stockBatches.variantId,
      entrepotId: stockBatches.warehouseId,
      entrepot: warehouses.name,
      entrepotActif: warehouses.isActive,
      numero: stockBatches.batchNumber,
      quantite: stockBatches.quantity,
      expiry: stockBatches.expiryDate,
      unite: units.name,
    })
    .from(stockBatches)
    .innerJoin(products, eq(products.id, stockBatches.productId))
    .leftJoin(warehouses, eq(warehouses.id, stockBatches.warehouseId))
    .leftJoin(units, eq(units.id, products.unitId))
    .where(conditions)
    // Un lot sans date passe après les lots datés, comme au serveur.
    .orderBy(sql`${stockBatches.expiryDate} is null`, asc(stockBatches.expiryDate), asc(products.name))
    .limit(f.limite ?? 100);

  const [{ total } = { total: 0 }] = await db
    .select({ total: sql<number>`count(*)` })
    .from(stockBatches)
    .innerJoin(products, eq(products.id, stockBatches.productId))
    .where(conditions);

  return {
    total: nb(total),
    elements: lignes.map((l) => {
      const quantite = nb(l.quantite);
      return {
        id: l.id,
        produitId: l.produitId,
        produit: l.produit,
        sku: l.sku || null,
        variantId: l.variantId,
        entrepotId: l.entrepotId,
        entrepot: l.entrepot ?? "-",
        entrepotActif: l.entrepotActif !== false,
        numero: l.numero,
        quantite,
        quantiteAffichee: formatUnitQuantity(quantite, l.unite?.trim() || "unité"),
        peremption: jourDuLot(l.expiry),
        etat: etatDuLot(l.expiry, maintenant, fenetre),
      };
    }),
  };
}

export interface PartSansDateLocale {
  produitId: string;
  produit: string;
  sku: string | null;
  variantId: string | null;
  entrepotId: string;
  entrepot: string;
  entrepotActif: boolean;
  /** Stock que rien ne date : stock − lots datés. */
  sansDate: number;
  sansDateAffichee: string;
  stock: number;
  stockAffiche: string;
}

/**
 * La marchandise PÉRISSABLE sans date, par article, variante et entrepôt :
 * le stock moins les lots datés.
 */
export async function partsSansDate(
  f: Omit<FiltresLots, "onglet"> = {}
): Promise<PartSansDateLocale[]> {
  const datee = sql<string>`(
    select coalesce(sum(cast(b.quantity as real)), 0) from stock_batches b
    where b.product_id = ${stocks.productId}
      and coalesce(b.variant_id, '') = coalesce(${stocks.variantId}, '')
      and b.warehouse_id = ${stocks.warehouseId}
      and b.expiry_date is not null
  )`;
  const stockTotal = sql<string>`sum(cast(${stocks.quantity} as real))`;
  const terme = (f.recherche ?? "").trim().toLowerCase();
  const conditions = and(
    eq(products.hasExpiryDate, true),
    eq(products.trackInventory, true),
    conditionEntrepot(stocks.warehouseId, f),
    f.produitId ? eq(stocks.productId, f.produitId) : undefined,
    terme
      ? or(
          like(sql`lower(${products.name})`, `%${terme}%`),
          like(sql`lower(${products.sku})`, `%${terme}%`)
        )
      : undefined
  );

  const lignes = await db
    .select({
      produitId: stocks.productId,
      produit: products.name,
      sku: products.sku,
      variantId: stocks.variantId,
      entrepotId: stocks.warehouseId,
      entrepot: warehouses.name,
      entrepotActif: warehouses.isActive,
      unite: units.name,
      stock: stockTotal,
      datee: sql<string>`max(${datee})`,
    })
    .from(stocks)
    .innerJoin(products, eq(products.id, stocks.productId))
    .leftJoin(warehouses, eq(warehouses.id, stocks.warehouseId))
    .leftJoin(units, eq(units.id, products.unitId))
    .where(conditions)
    .groupBy(stocks.productId, stocks.variantId, stocks.warehouseId)
    // ⚠ Les rayons sans part sans-date s'écartent AVANT la borne : écartés
    // après elle, les cent premiers rayons du catalogue (souvent entièrement
    // datés) mangeaient la page, et l'onglet « Sans date » restait vide.
    .having(sql`${stockTotal} - max(${datee}) > ${EPSILON_QUANTITE}`)
    .orderBy(asc(products.name))
    .limit(f.limite ?? 100);

  return lignes
    .map((l) => {
      const stock = nb(l.stock);
      const sansDate = Math.round((stock - nb(l.datee)) * 1000) / 1000;
      const unite = l.unite?.trim() || "unité";
      return {
        produitId: l.produitId,
        produit: l.produit,
        sku: l.sku || null,
        variantId: l.variantId,
        entrepotId: l.entrepotId,
        entrepot: l.entrepot ?? "-",
        entrepotActif: l.entrepotActif !== false,
        sansDate,
        sansDateAffichee: formatUnitQuantity(sansDate, unite),
        stock,
        stockAffiche: formatUnitQuantity(stock, unite),
      };
    })
    .filter((p) => p.sansDate > EPSILON_QUANTITE);
}

/** Les trois compteurs des onglets (et du tableau de bord), au même périmètre. */
export async function compteursPeremption(
  f: Omit<FiltresLots, "onglet" | "limite"> = {},
  maintenant: Date = new Date()
): Promise<{ perime: number; bientot: number; sansDate: number }> {
  const [perime, bientot, parts] = await Promise.all([
    listeLots({ ...f, onglet: "perime", limite: 1 }, maintenant),
    listeLots({ ...f, onglet: "bientot", limite: 1 }, maintenant),
    partsSansDate({ ...f, limite: 500 }),
  ]);
  return { perime: perime.total, bientot: bientot.total, sansDate: parts.length };
}

/**
 * La quantité PÉRIMÉE de chaque article dans un entrepôt, pour le comptoir.
 *
 * ⚠ `variant_id IS NULL` : le comptoir vend les articles sans variante, et
 * c'est ce que le serveur compte pour une vente sans variante. Un lot d'une
 * variante n'enlève rien à l'article nu.
 */
export async function perimesParArticle(
  entrepotId: string,
  maintenant: Date = new Date()
): Promise<Map<string, number>> {
  const { aujourdhui } = bornesPeremption(maintenant);
  const lignes = await db
    .select({
      produitId: stockBatches.productId,
      quantite: sql<string>`sum(${quantiteDuLot})`,
    })
    .from(stockBatches)
    .where(
      and(
        eq(stockBatches.warehouseId, entrepotId),
        isNull(stockBatches.variantId),
        isNotNull(stockBatches.expiryDate),
        lt(stockBatches.expiryDate, new Date(aujourdhui)),
        sql`${quantiteDuLot} > ${EPSILON_QUANTITE}`
      )
    )
    .groupBy(stockBatches.productId);
  return new Map(lignes.map((l) => [l.produitId, nb(l.quantite)]));
}

/**
 * La quantité PÉRIMÉE d'un rayon précis : un article, une variante, un
 * entrepôt. Sur la fiche d'un rayon, elle ôte du « disponible à la vente » ce
 * que le comptoir et le serveur refusent de vendre.
 */
export async function perimeDuRayon(
  rayon: { produitId: string; variantId: string | null; entrepotId: string },
  maintenant: Date = new Date()
): Promise<number> {
  const { aujourdhui } = bornesPeremption(maintenant);
  const [ligne] = await db
    .select({ quantite: sql<string>`coalesce(sum(${quantiteDuLot}), 0)` })
    .from(stockBatches)
    .where(
      and(
        eq(stockBatches.productId, rayon.produitId),
        rayon.variantId ? eq(stockBatches.variantId, rayon.variantId) : isNull(stockBatches.variantId),
        eq(stockBatches.warehouseId, rayon.entrepotId),
        isNotNull(stockBatches.expiryDate),
        lt(stockBatches.expiryDate, new Date(aujourdhui)),
        sql`${quantiteDuLot} > ${EPSILON_QUANTITE}`
      )
    );
  return nb(ligne?.quantite);
}
