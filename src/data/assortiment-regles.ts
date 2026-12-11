/**
 * Les règles PURES de la disponibilité, sans accès à la base.
 *
 * À part de `data/assortiment.ts` : celui-là ouvre SQLite au chargement (par
 * `@/db/client`), et un module qui construit une condition doit pouvoir être
 * importé par un test sans appareil.
 */
import { and, eq, exists, inArray, notInArray, or, sql } from "drizzle-orm";

import { productAvailabilities, products, stocks } from "@/db/schema";

/** PUR : un point de reprise dit-il la table complète ? */
export function estTiree(etat: { complet: Date | null; suite: boolean } | null): boolean {
  return Boolean(etat && etat.complet && !etat.suite);
}

/**
 * « L'article de la ligne courante est disponible dans l'un de ces entrepôts. »
 *
 * ⚠ Un ensemble VIDE rend `1 = 0`, jamais « tout » : un membre sans entrepôt
 * ne voit rien, il ne voit pas tout.
 */
export function conditionDisponible(entrepots: readonly string[]) {
  if (entrepots.length === 0) return sql`1 = 0`;
  return exists(
    sql`(select 1 from ${productAvailabilities} where ${and(
      eq(productAvailabilities.productId, products.id),
      inArray(productAvailabilities.warehouseId, [...entrepots]),
      eq(productAvailabilities.isDeleted, false)
    )})`
  );
}

/**
 * « La ligne de STOCK courante porte un article disponible dans SON entrepôt. »
 *
 * Le miroir de `q_ligne_disponible` du serveur (`StockViewSet`, les alertes) :
 * une ligne laissée à zéro par un article retiré de l'entrepôt ne se montre
 * plus dans les niveaux de stock.
 */
export function conditionLigneDisponible() {
  return exists(
    sql`(select 1 from ${productAvailabilities} where ${and(
      eq(productAvailabilities.productId, stocks.productId),
      eq(productAvailabilities.warehouseId, stocks.warehouseId),
      eq(productAvailabilities.isDeleted, false)
    )})`
  );
}

/**
 * « Disponible dans cet entrepôt, gestes encore en file compris » : la table
 * tirée, MOINS ce qu'un retrait en file retire, PLUS ce qu'un ajout en file
 * rend disponible (le dernier geste de chaque article l'emporte, voir
 * `gestesDeLEntrepot`).
 *
 * Le geste hors ligne n'écrit pas la table tirée : sans ces deux moitiés, un
 * article rendu disponible resterait introuvable dans la feuille qui vient de
 * le rendre disponible, et un article retiré y resterait proposé.
 */
export function conditionDisponibleOuEnFile(
  entrepot: string,
  ajoutes: readonly string[],
  retires: readonly string[]
) {
  const tiree = conditionDisponible([entrepot]);
  const sansRetires =
    retires.length > 0 ? and(tiree, notInArray(products.id, [...retires]))! : tiree;
  return ajoutes.length > 0 ? or(sansRetires, inArray(products.id, [...ajoutes]))! : sansRetires;
}
