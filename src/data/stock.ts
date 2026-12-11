/**
 * Lectures du stock.
 *
 * Miroir de `frontend/actions/stock.actions.ts` et `inventory.actions.ts`.
 *
 * **Les décimales voyagent en chaîne** (`quantity`, `avg_cost` sont des `text`
 * en base) : on ne les convertit en nombre qu'au moment d'un calcul, jamais
 * pour les transporter. Un panier en CDF à sept chiffres perd ses unités en
 * virgule flottante.
 */
import { and, asc, eq, sql } from "drizzle-orm";

import { db } from "@/db/client";
import { productAvailabilities, products, stockLocations, stocks, warehouses } from "@/db/schema";
import { assortimentTire, conditionLigneDisponible } from "@/data/assortiment";
import { etatDuRayon } from "@/data/etats-stock";
import { conditionEntrepot } from "@/data/perimetre-sql";
import type { PorteeEntrepot } from "@/features/perimetre/filtre-perimetre";

const nb = (v: string | null | undefined): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export interface RelevesStock {
  entrepots: number;
  produitsEnStock: number;
  unitesAuTotal: number;
  stockBas: number;
  enRupture: number;
  valeurTotale: number;
}

/**
 * Les six relevés du bandeau, dans l'ordre EXACT du back-office.
 *
 * La valorisation applique la règle unique du serveur : `avg_cost`, et à défaut
 * `product.cost_price`. Le back-office a longtemps eu deux formules, une par
 * écran, et le même stock ressortait à deux valeurs.
 */
/**
 * ⚠ `perimetre` : le défaut du membre. Sous « Consulter tous les entrepôts »,
 * la base locale porte TOUS les entrepôts ; le hub n'en montre par défaut que
 * les siens, comme le serveur.
 */
export async function relevesStock(perimetre: PorteeEntrepot = {}): Promise<RelevesStock> {
  const lignes = await db
    .select({
      productId: stocks.productId,
      quantity: stocks.quantity,
      avgCost: stocks.avgCost,
      costPrice: products.costPrice,
      reorderPoint: products.reorderPoint,
      trackInventory: products.trackInventory,
    })
    .from(stocks)
    .leftJoin(products, eq(products.id, stocks.productId))
    .where(conditionEntrepot(stocks.warehouseId, perimetre));

  const [{ n: entrepots } = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(warehouses)
    .where(conditionEntrepot(warehouses.id, perimetre));

  const produits = new Set<string>();
  let unites = 0;
  let bas = 0;
  let rupture = 0;
  let valeur = 0;

  for (const l of lignes) {
    produits.add(l.productId);
    const q = nb(l.quantity);
    unites += q;
    // « avg_cost, sinon cost_price » : la règle vit ici et nulle part ailleurs.
    valeur += q * (nb(l.avgCost) || nb(l.costPrice));
    // ┌────────────────────────────────────────────────────────────────────┐
    // │ « STOCK BAS » ET « EN RUPTURE » NE SE RECOUVRENT PAS.              │
    // │                                                                    │
    // │ Le relevé suivait `low_stock` du serveur, qui est une ALERTE et    │
    // │ compte donc aussi les rayons vides. Posé À CÔTÉ d'« En rupture »   │
    // │ dans le même cadran, cela affichait « Stock bas 2 · En rupture 2 » │
    // │ pour DEUX rayons : le marchand y lit quatre choses à traiter.      │
    // │                                                                    │
    // │ Pire, le chiffre MÈNE quelque part - `/rayon?etat=bas` - et cette  │
    // │ liste, elle, range en cases exclusives : on tapait sur « 2 » pour  │
    // │ arriver sur une liste vide. Un relevé doit compter ce que sa       │
    // │ destination montre.                                                │
    // │                                                                    │
    // │ `etatDuRayon` est donc la SEULE règle, ici comme dans la liste et  │
    // │ dans le document exporté. Elle est le miroir de `low_only` /       │
    // │ `healthy` du serveur, ceux qui partitionnent.                      │
    // └────────────────────────────────────────────────────────────────────┘
    const etat = etatDuRayon({
      total: q,
      seuil: Number(l.reorderPoint ?? 0),
      suitLeStock: Boolean(l.trackInventory),
    });
    if (etat === "rupture") rupture += 1;
    if (etat === "bas") bas += 1;
  }

  return {
    entrepots,
    produitsEnStock: produits.size,
    unitesAuTotal: unites,
    stockBas: bas,
    enRupture: rupture,
    valeurTotale: valeur,
  };
}

export interface EntrepotResume {
  id: string;
  nom: string;
  code: string;
  adresse: string | null;
  parDefaut: boolean;
  actif: boolean;
  valeurStock: number;
  // ⚠ `stockNegatifAutorise` A DISPARU, et la colonne reste au schéma tiré
  // jusqu'au lot E10. Le stock négatif n'existe plus sur la plateforme : le
  // serveur force la colonne à faux et refuse toute sortie sous zéro. La lire
  // encore ferait taire, sur un terminal resté à `true`, l'avertissement qui
  // annonce précisément ce refus.
}

/**
 * L'ordre des entrepôts, partout : par nom, SANS tenir compte de la casse.
 *
 * Sans `ORDER BY`, SQLite rend l'ordre d'insertion, c'est-à-dire celui du
 * tirage : la liste changeait d'ordre d'un terminal à l'autre, et d'un tirage
 * à l'autre sur le même terminal.
 */
const PAR_NOM = asc(sql`lower(${warehouses.name})`);

/** Entrepôts, avec la valeur du stock qu'ils portent. */
/**
 * Les entrepôts, SANS leur valorisation.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ `entrepots()` CHARGE TOUTES LES LIGNES DE STOCK, ET UN FILTRE N'EN A    │
 * │ QUE FAIRE.                                                               │
 * │                                                                          │
 * │ Elle joint `stocks` à `products` pour calculer une valeur de stock -     │
 * │ quinze mille lignes pour cinq mille produits sur trois dépôts. Or les    │
 * │ écrans filtrables surveillent `stocks` : la lecture se relancerait donc  │
 * │ à CHAQUE vente, sur l'écran ouvert, pour peupler une liste de trois      │
 * │ noms. C'est le défaut que `_get_stock_stats` a dû corriger côté serveur, │
 * │ transposé au terminal.                                                   │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * Le type reste `EntrepotResume` pour rester interchangeable avec `entrepots()`
 * là où la valorisation ne sert pas. ⚠ `valeurStock` y vaut ZÉRO, et le nom le
 * dit : l'afficher mentirait. Tout le reste - nom, code, adresse, entrepôt par
 * défaut, tolérance aux soldes négatifs - est exact.
 *
 * Employée par les filtres ET par les six feuilles de saisie, dont aucune ne
 * lit la valorisation. `entrepots()` reste pour les deux écrans qui la
 * montrent : le concentrateur de stock et la fiche d'un entrepôt.
 */
export async function entrepotsSansValorisation(): Promise<EntrepotResume[]> {
  const liste = await db.select().from(warehouses).orderBy(PAR_NOM);
  return liste.map((w) => ({
    id: w.id,
    nom: w.name,
    code: w.code,
    adresse: w.address?.trim() || null,
    parDefaut: Boolean(w.isDefault),
    actif: Boolean(w.isActive),
    valeurStock: 0,
  }));
}

export async function entrepots(perimetre: PorteeEntrepot = {}): Promise<EntrepotResume[]> {
  const liste = await db
    .select()
    .from(warehouses)
    .where(conditionEntrepot(warehouses.id, perimetre))
    .orderBy(PAR_NOM);
  const lignes = await db
    .select({
      warehouseId: stocks.warehouseId,
      quantity: stocks.quantity,
      avgCost: stocks.avgCost,
      costPrice: products.costPrice,
    })
    .from(stocks)
    .leftJoin(products, eq(products.id, stocks.productId));

  const valeurs = new Map<string, number>();
  for (const l of lignes) {
    const v = nb(l.quantity) * (nb(l.avgCost) || nb(l.costPrice));
    valeurs.set(l.warehouseId, (valeurs.get(l.warehouseId) ?? 0) + v);
  }

  return liste.map((w) => ({
    id: w.id,
    nom: w.name,
    code: w.code,
    adresse: w.address?.trim() || null,
    parDefaut: Boolean(w.isDefault),
    actif: Boolean(w.isActive),
    valeurStock: valeurs.get(w.id) ?? 0,
  }));
}

// --------------------------------------------------------------- lot 7

export interface DetailEntrepot extends EntrepotResume {
  /** L'entrepôt ne porte ni ville, ni téléphone, ni nom de responsable au
   *  manifeste : seul `manager_id` existe, et `users` n'est pas tiré. On ne
   *  fabrique donc pas ces champs - on les tait, ce qui est la seule chose
   *  honnête à faire d'une donnée qu'on n'a pas. Ils reviendront au lot 10,
   *  avec les utilisateurs. */
  responsableId: string | null;
  /** Nombre de lignes de stock, produits distincts. */
  produits: number;
  unitesAuTotal: number;
  stockBas: number;
  enRupture: number;
  /**
   * Les articles DISPONIBLES ici, avec ou sans stock ; `null` tant que la
   * table n'est pas tirée en entier (jamais un zéro inventé).
   */
  disponibles: number | null;
}

/**
 * Fiche d'un entrepôt. Miroir de `stock/warehouses/[id]/page.tsx`.
 *
 * `unitesAuTotal` additionne des unités de PRODUITS DIFFÉRENTS : le libellé
 * doit le dire, faute de quoi on lit un nombre de contenants. C'est la
 * correction que le back-office a dû appliquer à sa carte « Unités au total ».
 */
export async function detailEntrepot(id: string): Promise<DetailEntrepot | null> {
  const [w] = await db.select().from(warehouses).where(eq(warehouses.id, id)).limit(1);
  if (!w) return null;

  // Une ligne laissée à zéro par un article retiré d'ici ne compte plus,
  // comme au serveur (`q_ligne_disponible`).
  const tiree = await assortimentTire();
  const [lignes, [dispo]] = await Promise.all([
    db
      .select({
        quantity: stocks.quantity,
        avgCost: stocks.avgCost,
        costPrice: products.costPrice,
        reorderPoint: products.reorderPoint,
      })
      .from(stocks)
      .leftJoin(products, eq(products.id, stocks.productId))
      .where(and(eq(stocks.warehouseId, id), tiree ? conditionLigneDisponible() : undefined)),
    tiree
      ? db
          .select({ n: sql<number>`count(*)` })
          .from(productAvailabilities)
          .where(
            and(
              eq(productAvailabilities.warehouseId, id),
              eq(productAvailabilities.isDeleted, false)
            )
          )
      : Promise.resolve([null]),
  ]);

  let valeur = 0;
  let unites = 0;
  let bas = 0;
  let rupture = 0;
  for (const l of lignes) {
    const q = nb(l.quantity);
    const seuil = Number(l.reorderPoint ?? 0);
    unites += q;
    valeur += q * (nb(l.avgCost) || nb(l.costPrice));
    if (q <= 0) rupture += 1;
    else if (seuil > 0 && q <= seuil) bas += 1;
  }

  return {
    id: w.id,
    nom: w.name,
    code: w.code,
    adresse: w.address?.trim() || null,
    responsableId: w.managerId ?? null,
    parDefaut: Boolean(w.isDefault),
    actif: Boolean(w.isActive),
    valeurStock: valeur,
    produits: lignes.length,
    unitesAuTotal: unites,
    stockBas: bas,
    enRupture: rupture,
    disponibles: dispo ? Number(dispo.n) : null,
  };
}

export interface EmplacementStock {
  id: string;
  nom: string;
  code: string;
}

/**
 * Les emplacements ACTIFS d'un entrepôt. Miroir de
 * `GET /stock-locations/by-warehouse/{id}/`.
 *
 * `stock_locations` descend au tirage avec `warehouse_path='warehouse_id'` : le
 * terminal n'a que celles de ses entrepôts, exactement le périmètre que le
 * serveur autoriserait. Sans entrepôt, aucune liste : proposer les emplacements
 * d'un dépôt qu'on n'a pas choisi ferait ranger une réception au mauvais rayon.
 */
export async function emplacementsDeLEntrepot(
  entrepot: string | null
): Promise<EmplacementStock[]> {
  if (!entrepot) return [];
  const lignes = await db
    .select({
      id: stockLocations.id,
      nom: stockLocations.name,
      code: stockLocations.code,
    })
    .from(stockLocations)
    .where(and(eq(stockLocations.warehouseId, entrepot), eq(stockLocations.isActive, true)))
    .orderBy(stockLocations.name);
  return lignes.map((l) => ({ id: l.id, nom: l.nom, code: l.code }));
}
