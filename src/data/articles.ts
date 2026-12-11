/**
 * Lectures du catalogue. Miroir de `frontend/actions/products.actions.ts`.
 *
 * La lisibilité gros/détail passe par `@vente-facile/core` et jamais par un
 * calcul local : `getPackaging` décide s'il y a un conditionnement,
 * `formatPackagedSplit` rend un partage DÉJÀ connu sans jamais le redécouper.
 * Redécouper au facteur du jour donnerait « 10 casiers » pour cinq casiers plus
 * cent vingt bouteilles, et le facteur a pu changer depuis.
 */
import { and, eq, inArray, isNull, like, not, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import {
  availableSplit,
  formatPackagedSplit,
  formatUnitQuantity,
  getPackaging,
  type Packaging,
} from "@vente-facile/core";

import { ordreArbre } from "@/data/categories-arbre";
import { conditionCatalogue } from "@/data/perimetre-catalogue";
import {
  assortimentTire,
  borneDisponible,
  conditionDisponibleOuEnFile,
  gestesEnFile,
} from "@/data/assortiment";
import { db } from "@/db/client";
import { imageArticle, pendingProductPhotos, photoEnAttente } from "@/data/image-article";
import { brands, categories, products, stocks, units, warehouses } from "@/db/schema";
import type { GenreReferentiel } from "@/features/inventaire/referentiel";
import { pireEnvoi } from "@/data/envoi";
import { enAttenteParType, type EtatEnvoi } from "@/sync";
import { corpsDepuisLigne, type CorpsArticle } from "@/features/inventaire/edition-article";

export interface ArticleListe {
  id: string;
  nom: string;
  sku: string | null;
  categorie: string | null;
  marque: string | null;
  actif: boolean;
  suitLeStock: boolean;
  /** « 3 casiers + 7 bouteilles », ou « 147 bouteilles », ou null si non suivi. */
  stockAffiche: string | null;
  prix: string | null;
  /** URL de la photo, absente pour la majorité des articles. */
  image: string | null;
}

export interface FiltresArticles {
  recherche?: string;
  limite?: number;
  offset?: number;
  /**
   * Les entrepôts qui bornent le catalogue. **Requis**, et c'est voulu.
   *
   * ┌────────────────────────────────────────────────────────────────────────┐
   * │ UN PÉRIMÈTRE FACULTATIF EST UN PÉRIMÈTRE QU'UN APPELANT OUBLIERA.     │
   * │                                                                        │
   * │ Le rendre obligatoire fait NOMMER chaque site par le compilateur, au   │
   * │ lieu de laisser un écran montrer le catalogue entier sans que rien ne  │
   * │ le signale. `null` est une décision explicite : « aucune restriction », │
   * │ le cas du propriétaire.                                                │
   * └────────────────────────────────────────────────────────────────────────┘
   *
   * Il vient de `usePerimetreCatalogue()`.
   */
  entrepotsCatalogue: string[] | null;
}

export async function listeArticles(
  // Aucun défaut : un `= {}` laisserait un appelant lire le catalogue entier
  // sans périmètre, ce que le champ requis existe pour empêcher.
  f: FiltresArticles
): Promise<{
  elements: ArticleListe[];
  total: number;
  /**
   * Correspondances HORS du périmètre du membre : un article qui existe
   * ailleurs ne se propose pas à la création (décision 20). Zéro sans
   * recherche ou sans borne.
   */
  ailleurs: number;
}> {
  const terme = (f.recherche ?? "").trim();
  const motif = `%${terme.toLowerCase()}%`;
  const filtre = terme
    ? or(
        like(sql`lower(${products.name})`, motif),
        like(sql`lower(${products.sku})`, motif),
        like(sql`lower(${products.barcode})`, motif)
      )
    : undefined;

  // ⚠ LA MÊME CONDITION DANS LE COMPTE ET DANS LES LIGNES. Un compteur qui
  // annonce un périmètre plus large que la liste qu'il coiffe se lit comme une
  // troncature, et le marchand cherche les articles manquants.
  const perimetre = conditionCatalogue(f.entrepotsCatalogue, await assortimentTire());

  const [[{ n: total } = { n: 0 }], [{ n: ailleurs } = { n: 0 }]] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)` })
      .from(products)
      .where(and(eq(products.isDeleted, false), filtre, perimetre)),
    filtre && perimetre
      ? db
          .select({ n: sql<number>`count(*)` })
          .from(products)
          .where(and(eq(products.isDeleted, false), filtre, not(perimetre)))
      : Promise.resolve([{ n: 0 }]),
  ]);

  const lignes = await db
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      image: imageArticle,
      isActive: products.isActive,
      trackInventory: products.trackInventory,
      sellingPrice: products.sellingPrice,
      sellingMode: products.sellingMode,
      unitsPerPackage: products.unitsPerPackage,
      categorie: categories.name,
      marque: brands.name,
      unite: units.name,
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .leftJoin(brands, eq(brands.id, products.brandId))
    .leftJoin(units, eq(units.id, products.unitId))
    .leftJoin(pendingProductPhotos, photoEnAttente)
    .where(and(eq(products.isDeleted, false), filtre, perimetre))
    .orderBy(products.name)
    .limit(f.limite ?? 50)
    .offset(f.offset ?? 0);

  // ┌──────────────────────────────────────────────────────────────────────┐
  // │ LE STOCK AFFICHÉ EST BORNÉ AU PÉRIMÈTRE, ET IL NE L'ÉTAIT PAS.      │
  // │                                                                      │
  // │ Cette lecture chargeait TOUTE la table `stocks` puis sommait en       │
  // │ JavaScript : la liste annonçait donc à un caissier de WH-MAIN le      │
  // │ stock de WH-NORD compris, quand le serveur annote le total BORNÉ      │
  // │ (`_annotate_product_total_stock(queryset, effective_wh_ids)`). Deux   │
  // │ chiffres pour le même article selon la surface.                       │
  // │                                                                      │
  // │ La sélection descend en SQL du même coup : balayer la table entière   │
  // │ pour en garder cinquante lignes coûtait d'autant plus que le          │
  // │ catalogue grandit, et `ids.includes` en faisait une comparaison par   │
  // │ ligne et par article.                                                 │
  // └──────────────────────────────────────────────────────────────────────┘
  const ids = lignes.map((l) => l.id);
  const compteurs = new Map<string, { paquets: number; vrac: number; total: number }>();
  if (ids.length > 0) {
    const bornes = f.entrepotsCatalogue;
    const s = await db
      .select({
        productId: stocks.productId,
        quantity: stocks.quantity,
        packageQuantity: stocks.packageQuantity,
        looseQuantity: stocks.looseQuantity,
      })
      .from(stocks)
      .where(
        and(
          inArray(stocks.productId, ids),
          // `null` : aucune restriction. Une liste VIDE ne laisse passer aucun
          // stock, ce qui est juste - le membre n'accède à aucun dépôt.
          bornes === null ? undefined : inArray(stocks.warehouseId, bornes)
        )
      );
    for (const r of s) {
      const c = compteurs.get(r.productId) ?? { paquets: 0, vrac: 0, total: 0 };
      c.paquets += Number(r.packageQuantity ?? 0);
      c.vrac += Number(r.looseQuantity ?? 0);
      c.total += Number(r.quantity ?? 0);
      compteurs.set(r.productId, c);
    }
  }

  const elements: ArticleListe[] = lignes.map((l) => {
    const conditionnement = getPackaging({
      selling_mode: l.sellingMode,
      units_per_package: l.unitsPerPackage,
      unit_name: l.unite,
    });
    const c = compteurs.get(l.id);

    let stockAffiche: string | null = null;
    if (!l.trackInventory) {
      // Le back-office écrit « - » pour un produit non suivi, et « Non suivi »
      // sur sa fiche. On ne dit JAMAIS « 0 » : ce serait affirmer une rupture.
      stockAffiche = null;
    } else if (!c) {
      stockAffiche = null;
    } else if (conditionnement) {
      stockAffiche = formatPackagedSplit(conditionnement, c.paquets, c.vrac);
    } else {
      stockAffiche = `${formatUnitQuantity(c.total, l.unite ?? "unité")}`;
    }

    return {
      id: l.id,
      nom: l.name,
      sku: l.sku ?? null,
      categorie: l.categorie ?? null,
      marque: l.marque ?? null,
      actif: Boolean(l.isActive),
      suitLeStock: Boolean(l.trackInventory),
      stockAffiche,
      prix: l.sellingPrice ?? null,
      image: l.image ?? null,
    };
  });

  return { elements, total, ailleurs: Number(ailleurs) };
}

/** Compteurs des liens rapides de rubrique : Catégories, Marques, Unités. */
export async function compteursRubriques(): Promise<{
  categories: number;
  marques: number;
  unites: number;
}> {
  const un = async (t: typeof categories | typeof brands | typeof units) => {
    const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)` }).from(t);
    return n;
  };
  return {
    categories: await un(categories),
    marques: await un(brands),
    unites: await un(units),
  };
}

// ------------------------------------------------------------------- lot 8

const nb = (v: string | number | null | undefined): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Marge sur le PRIX DE VENTE, convention du projet (session 2026-08-15).
 *
 * La calculer sur le prix d'achat donnerait un chiffre plus flatteur et faux.
 * `null` quand un des deux prix manque : une marge de 0 % affirmerait qu'on
 * vend à prix coûtant, ce qui n'est pas la même chose que « on ne sait pas ».
 */
function marge(achat: number, vente: number): number | null {
  if (vente <= 0 || achat <= 0) return null;
  return ((vente - achat) / vente) * 100;
}

/**
 * Un couple achat / vente, pour un canal.
 *
 * Le produit porte QUATRE prix, deux par canal (`apps/products/pricing.py`) :
 *   détail : `cost_price` et `selling_price`, TOUJOURS à l'unité de détail
 *   gros   : `package_cost_price` et `wholesale_price`, au contenant entier
 *
 * Les mélanger est le piège : `cost_price` est la seule grandeur avec laquelle
 * le coût moyen pondéré et les lots FIFO savent travailler.
 */
export interface PrixCanal {
  canal: "retail" | "wholesale";
  label: string;
  achat: number | null;
  vente: number | null;
  /** Marge sur le PRIX DE VENTE. Null quand un des deux prix manque. */
  margePourcent: number | null;
}

export interface DetailArticle {
  id: string;
  nom: string;
  sku: string | null;
  /** URL de la photo, absente pour la majorité des articles. */
  image: string | null;
  codeBarres: string | null;
  description: string;
  categorie: string | null;
  marque: string | null;
  actif: boolean;

  /** Les QUATRE prix par canal, dans l'ordre du back-office. */
  prix: PrixCanal[];
  prixAchat: number;
  /** Marge sur le PRIX DE VENTE, convention du projet. */
  margePourcent: number | null;

  suitLeStock: boolean;
  seuilReassort: number;
  uniteDetail: string | null;
  uniteContenant: string | null;
  unitesParContenant: number | null;
  modeVente: string | null;

  taxable: boolean;
  tauxTaxe: number;

  /** Stock par entrepôt, lisible en contenants. */
  stocks: { entrepot: string; affiche: string; total: number }[];
}

/**
 * Fiche d'un article. Miroir de `app/dashboard/products/[id]`.
 *
 * **La marge se calcule sur le PRIX DE VENTE**, pas sur le prix d'achat :
 * c'est la convention du projet, posée à la session 2026-08-15, et l'inverser
 * donnerait un chiffre plus flatteur et faux.
 *
 * `null` ne se lit jamais comme zéro : un prix de canal non défini s'affiche
 * « Non défini », pas « 0 ».
 */
export async function detailArticle(id: string): Promise<DetailArticle | null> {
  /*
   * ┌──────────────────────────────────────────────────────────────────────┐
   * │ `alias` ÉTAIT CHARGÉ PAR UN IMPORT DYNAMIQUE, ET LA FICHE RESTAIT    │
   * │ EN CHARGEMENT.                                                       │
   * │                                                                      │
   * │ `await import("drizzle-orm/sqlite-core")` était le SEUL import       │
   * │ dynamique du dépôt - les cinq autres modules qui se servent d'`alias`│
   * │ l'importent en tête, et ce fichier LE FAISAIT DÉJÀ (voir plus haut). │
   * │                                                                      │
   * │ Metro sert un `import()` par une requête au serveur de              │
   * │ développement, et cette requête n'a AUCUN délai de garde : quand le  │
   * │ pont est encombré, la promesse ne se règle jamais. `useLecture`      │
   * │ n'atteint alors ni son `then` ni son `catch`, donc `donnees` reste à │
   * │ `null` - et la fiche concluait « Article introuvable » sur un        │
   * │ article bel et bien présent en base (vérifié : 100 lignes, la sienne │
   * │ comprise).                                                           │
   * │                                                                      │
   * │ Rien ne justifiait le report : `alias` est une fonction de quelques  │
   * │ lignes, dans un paquet que ce module charge déjà.                    │
   * └──────────────────────────────────────────────────────────────────────┘
   */
  const uniteDetail = alias(units, "unite_detail");
  const uniteContenant = alias(units, "unite_contenant");

  const [l] = await db
    .select({
      produit: products,
      image: imageArticle,
      categorie: categories.name,
      marque: brands.name,
      unite: uniteDetail.name,
      uniteContenant: uniteContenant.name,
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .leftJoin(brands, eq(brands.id, products.brandId))
    .leftJoin(uniteDetail, eq(uniteDetail.id, products.unitId))
    .leftJoin(uniteContenant, eq(uniteContenant.id, products.packagingUnitId))
    .leftJoin(pendingProductPhotos, photoEnAttente)
    .where(eq(products.id, id))
    .limit(1);
  if (!l) return null;

  const p = l.produit;
  const lignesStock = await db
    .select({
      quantity: stocks.quantity,
      packageQuantity: stocks.packageQuantity,
      looseQuantity: stocks.looseQuantity,
      entrepot: warehouses.name,
    })
    .from(stocks)
    .leftJoin(warehouses, eq(warehouses.id, stocks.warehouseId))
    .where(eq(stocks.productId, id));

  const vente = nb(p.sellingPrice);
  const achat = nb(p.costPrice);

  const cond =
    p.unitsPerPackage && p.unitsPerPackage > 1
      ? getPackaging({
          selling_mode: p.sellingMode,
          units_per_package: p.unitsPerPackage,
          unit_name: l.unite,
          packaging_unit_name: l.uniteContenant,
        })
      : null;

  return {
    id: p.id,
    nom: p.name,
    sku: p.sku?.trim() || null,
    image: l.image?.trim() || null,
    codeBarres: p.barcode?.trim() || null,
    description: p.shortDescription ?? "",
    categorie: l.categorie ?? null,
    marque: l.marque ?? null,
    actif: Boolean(p.isActive),

    // Les DEUX canaux, chacun avec son couple achat / vente.
    prix: [
      {
        canal: "retail",
        label: `Détail${l.unite ? ` (${l.unite})` : ""}`,
        achat: achat || null,
        vente: vente || null,
        margePourcent: marge(achat, vente),
      },
      {
        canal: "wholesale",
        label: `Gros${l.uniteContenant ? ` (${l.uniteContenant})` : ""}`,
        achat: nb(p.packageCostPrice) || null,
        vente: nb(p.wholesalePrice) || null,
        margePourcent: marge(nb(p.packageCostPrice), nb(p.wholesalePrice)),
      },
    ],
    prixAchat: achat,
    margePourcent: marge(achat, vente),

    suitLeStock: Boolean(p.trackInventory),
    seuilReassort: Number(p.reorderPoint ?? 0),
    uniteDetail: l.unite ?? null,
    uniteContenant: l.uniteContenant ?? null,
    unitesParContenant: p.unitsPerPackage ?? null,
    modeVente: p.sellingMode ?? null,

    taxable: Boolean(p.isTaxable),
    tauxTaxe: nb(p.taxRate),

    stocks: lignesStock.map((s) => {
      const total = nb(s.quantity);
      return {
        entrepot: s.entrepot ?? "Entrepôt",
        affiche: cond
          ? formatPackagedSplit(cond, nb(s.packageQuantity), nb(s.looseQuantity))
          : `${formatUnitQuantity(total, l.unite ?? "unité")}`,
        total,
      };
    }),
  };
}

export interface EntreeReferentiel {
  id: string;
  genre: GenreReferentiel;
  nom: string;
  detail: string | null;
  actif: boolean;
  /** Nombre de produits qui s'y rattachent. */
  produits: number;
  /** Catégories et marques. `null` pour une unité, qui n'en porte pas. */
  slug: string | null;
  /** Unités seulement. */
  symbole: string | null;
  /** Catégories seulement. */
  parentId: string | null;
  /** Rang dans l'arbre. Toujours zéro hors catégories. */
  profondeur: number;
}

/**
 * Catégories, marques ou unités, avec leur nombre de produits.
 *
 * Les CATÉGORIES descendent dans l'ordre d'un parcours d'arbre : « Sodas »
 * doit se lire SOUS « Boissons », faute de quoi le marchand ne voit pas que
 * l'une contient l'autre, et créer une sous-catégorie devient invérifiable.
 *
 * ⚠ Le filtre `is_deleted` est de la DÉFENSE EN PROFONDEUR, pas le correctif
 * qu'on croit : le tirage supprime PHYSIQUEMENT les lignes marquées
 * (`ingest.ts::deleteRows`), donc une catégorie supprimée sur le web a déjà
 * disparu d'ici. Il couvre le cas d'une ligne écrite `is_deleted` sans
 * `deleted_at`, qui n'engendre aucune pierre tombale.
 */
export async function referentiel(
  genre: GenreReferentiel
): Promise<EntreeReferentiel[]> {
  const tousProduits = await db
    .select({
      categoryId: products.categoryId,
      brandId: products.brandId,
      unitId: products.unitId,
    })
    .from(products);

  const compter = (choisir: (p: (typeof tousProduits)[number]) => string | null) => {
    const m = new Map<string, number>();
    for (const p of tousProduits) {
      const cle = choisir(p);
      if (cle) m.set(cle, (m.get(cle) ?? 0) + 1);
    }
    return m;
  };

  if (genre === "categories") {
    const n = compter((p) => p.categoryId);
    const lignes = await db
      .select()
      .from(categories)
      .where(or(eq(categories.isDeleted, false), isNull(categories.isDeleted)))
      // `(sort_order, name)`, miroir de `Category.Meta.ordering`.
      .orderBy(categories.sortOrder, categories.name);
    const noms = new Map(lignes.map((c) => [c.id, c.name]));
    return ordreArbre(
      lignes.map((c) => ({ ...c, parentId: c.parentId ?? null }))
    ).map((r) => ({
      id: r.item.id,
      genre,
      nom: r.item.name,
      // Le NOM du parent, jamais « Sous-catégorie » : cette étiquette ne disait
      // pas SOUS QUOI, et c'est la seule chose qu'on vient y chercher. C'est
      // aussi ce que porte la colonne « Catégorie parente » du back-office.
      detail: r.item.parentId ? (noms.get(r.item.parentId) ?? null) : null,
      actif: Boolean(r.item.isActive),
      produits: n.get(r.item.id) ?? 0,
      slug: r.item.slug,
      symbole: null,
      parentId: r.item.parentId ?? null,
      profondeur: r.profondeur,
    }));
  }

  if (genre === "marques") {
    const n = compter((p) => p.brandId);
    const lignes = await db
      .select()
      .from(brands)
      .where(or(eq(brands.isDeleted, false), isNull(brands.isDeleted)))
      .orderBy(brands.name);
    return lignes.map((b) => ({
      id: b.id,
      genre,
      nom: b.name,
      detail: null,
      actif: Boolean(b.isActive),
      produits: n.get(b.id) ?? 0,
      slug: b.slug,
      symbole: null,
      parentId: null,
      profondeur: 0,
    }));
  }

  const n = compter((p) => p.unitId);
  const lignes = await db.select().from(units).orderBy(units.name);
  return lignes.map((u) => ({
    id: u.id,
    genre,
    nom: u.name,
    detail: u.symbol?.trim() || null,
    // Une UNITÉ n'a pas de drapeau d'activité au manifeste : elle est toujours
    // utilisable. Inventer un `false` ferait griser des unités valides.
    actif: true,
    produits: n.get(u.id) ?? 0,
    slug: null,
    symbole: u.symbol,
    parentId: null,
    profondeur: 0,
  }));
}

/**
 * Noms de produits par identifiant.
 *
 * Le journal d'opérations ne porte QUE des identifiants, parce que c'est ce que
 * le serveur attend. Une fiche en attente d'envoi doit pourtant se lire : elle
 * relit donc les noms dans le catalogue local, en UNE requête plutôt qu'une par
 * ligne.
 */
export async function nomsDeProduits(
  ids: string[]
): Promise<Map<string, string>> {
  const uniques = [...new Set(ids.filter(Boolean))];
  if (uniques.length === 0) return new Map();
  const lignes = await db
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(inArray(products.id, uniques));
  return new Map(lignes.map((l) => [l.id, l.name]));
}

/** Un article, tel que la SAISIE D'UN MOUVEMENT en a besoin. */
export interface ArticlePourMouvement {
  id: string;
  nom: string;
  sku: string | null;
  /** La photo à afficher (`data/image-article.ts`), ou `null`. */
  image: string | null;
  conditionnement: Packaging | null;
  aUneDatePeremption: boolean;
  /** Les quatre prix de la FICHE, en chaînes : ils ne servent qu'à préremplir. */
  coutDetail: string | null;
  coutContenant: string | null;
  prixDetail: string | null;
  prixGros: string | null;
}

/**
 * La condition « disponible dans cet entrepôt », une fois la table tirée en
 * entier (`assortimentTire`) : avant, elle viderait les feuilles au premier
 * tirage d'un terminal mis à jour.
 */
function bornePourEntrepot(entrepot: string | null) {
  return borneDisponible(entrepot);
}

/**
 * Le catalogue ENTIER, pour la saisie d'un mouvement de stock.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ CE N'EST PAS `chercherArticles`, ET LA DIFFÉRENCE EST DU MÉTIER.        │
 * │                                                                          │
 * │ Celui-là sert le COMPTOIR : il borne à `is_sellable`, joint le stock de  │
 * │ l'entrepôt de la session, applique le verrou d'inventaire et retranche   │
 * │ la réserve des ventes en file. Un consommable ou une matière première    │
 * │ n'y figure donc PAS - et c'est précisément ce qu'un magasinier           │
 * │ approvisionne. La recherche du back-office ne demande, elle, que         │
 * │ `is_active` : aucune condition de vendabilité.                           │
 * │                                                                          │
 * │ ⚠ Ce n'est pas non plus ce que fait `full_catalog=true` côté serveur, et │
 * │ la confusion est facile : ce drapeau lève le PÉRIMÈTRE ENTREPÔT, pas la  │
 * │ vendabilité. Il n'a d'équivalent à chercher nulle part ici, la table     │
 * │ `products` descendant entière au tirage.                                 │
 * │                                                                          │
 * │ Aucune jointure sur `stocks` : une entrée est légitime sur un article    │
 * │ qui n'a encore aucune ligne dans ce dépôt - c'est même le cas du         │
 * │ « stock initial ».                                                       │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
export async function chercherArticlesPourMouvement(
  terme: string,
  limite: number,
  /**
   * L'entrepôt de la saisie : seuls ses articles DISPONIBLES sont proposés
   * (décision 10), une entrée sur un autre étant refusée par le serveur.
   * REQUIS, sans défaut : un appelant qui l'oublierait chercherait dans tout
   * le catalogue. `null` seulement quand aucun entrepôt n'est encore choisi.
   */
  disponibleDans: string | null
): Promise<ArticlePourMouvement[]> {
  // DEUX ALIAS D'UNITÉ, et il en faut deux : une seule jointure ferait porter
  // au contenant le nom de l'unité de détail, et tout article conditionné
  // s'afficherait « 2 bouteilles + 3 bouteilles ». Défaut déjà payé, et
  // documenté dans `features/pos/catalogue.ts`.
  const uniteDetail = alias(units, "unite_detail_mvt");
  const uniteContenant = alias(units, "unite_contenant_mvt");

  const motif = terme.trim();
  const conditions = [
    eq(products.isActive, true),
    or(eq(products.isDeleted, false), isNull(products.isDeleted))!,
  ];
  if (motif) {
    const m = `%${motif.toLowerCase()}%`;
    conditions.push(
      or(
        like(sql`lower(coalesce(${products.name}, ''))`, m),
        like(sql`lower(coalesce(${products.sku}, ''))`, m),
        like(sql`lower(coalesce(${products.barcode}, ''))`, m)
      )!
    );
  }
  const borne = await bornePourEntrepot(disponibleDans);
  if (borne) conditions.push(borne);

  const lignes = await db
    .select({
      id: products.id,
      nom: products.name,
      sku: products.sku,
      image: imageArticle,
      sellingMode: products.sellingMode,
      unitsPerPackage: products.unitsPerPackage,
      uniteDetail: uniteDetail.name,
      uniteContenant: uniteContenant.name,
      coutDetail: products.costPrice,
      coutContenant: products.packageCostPrice,
      prixDetail: products.sellingPrice,
      prixGros: products.wholesalePrice,
      perissable: products.hasExpiryDate,
    })
    .from(products)
    .leftJoin(uniteDetail, eq(uniteDetail.id, products.unitId))
    .leftJoin(uniteContenant, eq(uniteContenant.id, products.packagingUnitId))
    .leftJoin(pendingProductPhotos, photoEnAttente)
    .where(and(...conditions))
    .orderBy(products.name)
    .limit(limite);

  return lignes.map((l) => ({
    id: l.id,
    nom: l.nom,
    sku: l.sku || null,
    image: l.image ?? null,
    // `getPackaging` et JAMAIS un `unitsPerPackage > 1` maison : lui seul
    // impose le facteur >= 2 et rend `null` sur un article vendu au détail
    // seul. Le back-office écrit la condition à la main et perd cette garde.
    conditionnement: getPackaging({
      selling_mode: l.sellingMode,
      units_per_package: l.unitsPerPackage,
      unit_name: l.uniteDetail,
      packaging_unit_name: l.uniteContenant,
    }),
    aUneDatePeremption: Boolean(l.perissable),
    coutDetail: l.coutDetail || null,
    coutContenant: l.coutContenant || null,
    prixDetail: l.prixDetail || null,
    prixGros: l.prixGros || null,
  }));
}

/** Un article, tel que la saisie d'un TRANSFERT en a besoin. */
export interface ArticlePourTransfert {
  id: string;
  nom: string;
  sku: string | null;
  /** La photo à afficher (`data/image-article.ts`), ou `null`. */
  image: string | null;
  conditionnement: Packaging | null;
  /**
   * Ce que porte l'entrepôt SOURCE, réservations imputées comme au comptoir.
   * `null` quand aucune ligne de stock n'existe pour ce dépôt : ce n'est PAS
   * zéro, et l'écran doit le dire autrement.
   */
  disponible: { contenants: number; vrac: number; total: number } | null;
  /** Le partage BRUT du rayon, réservations comprises. Pour le rappel « en rayon ». */
  rayon: { contenants: number; vrac: number; total: number } | null;
}

/**
 * Le catalogue, pour la saisie d'un TRANSFERT depuis un entrepôt donné.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ CE N'EST PAS `chercherArticles` DU COMPTOIR, ET LA DIFFÉRENCE EST DU     │
 * │ MÉTIER.                                                                  │
 * │                                                                          │
 * │ Celui-là borne à `is_sellable`, applique le VERROU D'INVENTAIRE et       │
 * │ retranche la réserve des ventes en file. Aucune de ces trois règles n'a  │
 * │ sa place ici : un consommable ou une matière première se transfère entre │
 * │ dépôts sans jamais se vendre, un inventaire en cours dans un magasin ne  │
 * │ dit rien de ce qu'on peut expédier depuis la réserve, et une vente en    │
 * │ file n'est pas une expédition. Le serveur ne pose d'ailleurs aucune de   │
 * │ ces conditions sur un transfert.                                         │
 * │                                                                          │
 * │ C'est le même écart que celui trouvé au lot des mouvements, sur l'autre  │
 * │ formulaire d'entrepôt : `chercherArticlesPourMouvement` a été écrit pour │
 * │ la même raison. Il ne convient pas ici pour autant : un transfert a      │
 * │ besoin du DISPONIBLE de la source, qu'un mouvement d'entrée ignore.      │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * La jointure sur `stocks` est un LEFT JOIN, borné au dépôt : un article sans
 * ligne dans ce dépôt reste trouvable, et son disponible vaut `null` - qui ne
 * se lit jamais comme zéro.
 */
export async function chercherArticlesPourTransfert(
  entrepotSource: string,
  terme: string,
  limite = 30
): Promise<ArticlePourTransfert[]> {
  // Seuls les articles DISPONIBLES dans l'entrepôt de la saisie (la source
  // d'un transfert, le dépôt d'une réquisition) : le serveur refuse le reste.
  const borne = await bornePourEntrepot(entrepotSource);
  // DEUX ALIAS D'UNITÉ, et il en faut deux : une seule jointure ferait porter
  // au contenant le nom de l'unité de détail, et tout article conditionné
  // s'afficherait « 2 bouteilles + 3 bouteilles ».
  const uniteDetail = alias(units, "unite_detail_trf");
  const uniteContenant = alias(units, "unite_contenant_trf");

  const motif = terme.trim();
  const conditions = [
    eq(products.isActive, true),
    or(eq(products.isDeleted, false), isNull(products.isDeleted))!,
  ];
  if (motif) {
    const m = `%${motif.toLowerCase()}%`;
    conditions.push(
      or(
        like(sql`lower(coalesce(${products.name}, ''))`, m),
        like(sql`lower(coalesce(${products.sku}, ''))`, m),
        like(sql`lower(coalesce(${products.barcode}, ''))`, m)
      )!
    );
  }

  if (borne) conditions.push(borne);

  const lignes = await db
    .select({
      id: products.id,
      nom: products.name,
      sku: products.sku,
      image: imageArticle,
      sellingMode: products.sellingMode,
      unitsPerPackage: products.unitsPerPackage,
      uniteDetail: uniteDetail.name,
      uniteContenant: uniteContenant.name,
      quantite: stocks.quantity,
      reserve: stocks.reservedQuantity,
      contenants: stocks.packageQuantity,
      vrac: stocks.looseQuantity,
    })
    .from(products)
    .leftJoin(uniteDetail, eq(uniteDetail.id, products.unitId))
    .leftJoin(uniteContenant, eq(uniteContenant.id, products.packagingUnitId))
    .leftJoin(pendingProductPhotos, photoEnAttente)
    .leftJoin(
      stocks,
      // Sans variante : le disponible d'un article, comme au comptoir. Une
      // ligne par variante multiplierait l'article dans la liste.
      and(
        eq(stocks.productId, products.id),
        eq(stocks.warehouseId, entrepotSource),
        isNull(stocks.variantId)
      )
    )
    .where(and(...conditions))
    .orderBy(products.name)
    .limit(limite);

  return lignes.map((l) => {
    // `getPackaging` et JAMAIS un `unitsPerPackage > 1` maison : lui seul
    // impose le facteur >= 2 et rend `null` sur un article vendu au détail
    // seul.
    const conditionnement = getPackaging({
      selling_mode: l.sellingMode,
      units_per_package: l.unitsPerPackage,
      unit_name: l.uniteDetail,
      packaging_unit_name: l.uniteContenant,
    });

    // Pas de ligne de stock dans ce dépôt : on ne fabrique pas un zéro.
    if (l.quantite == null) {
      return { id: l.id, nom: l.nom, sku: l.sku || null, image: l.image ?? null, conditionnement, disponible: null, rayon: null };
    }

    const total = Number(l.quantite ?? 0);
    const reserve = Number(l.reserve ?? 0);
    const contenants = Number(l.contenants ?? 0);
    const vrac = Number(l.vrac ?? 0);

    // La MÊME imputation des réservations que le contrôle de vente : ce qui
    // s'affiche comme disponible est exactement ce que le serveur opposera à
    // l'expédition (`available_split`).
    const dispo = availableSplit(
      {
        quantity: total,
        reserved_quantity: reserve,
        package_quantity: contenants,
        loose_quantity: vrac,
      },
      conditionnement?.factor ?? null
    );

    return {
      id: l.id,
      nom: l.nom,
      sku: l.sku || null,
      image: l.image ?? null,
      conditionnement,
      disponible: {
        contenants: dispo.packages,
        vrac: dispo.loose,
        total: Math.max(0, total - reserve),
      },
      rayon: { contenants, vrac, total },
    };
  });
}

// ------------------------------------------------- modification d'un article

/** D'où part le formulaire de modification d'un article. */
export interface ArticleAEditer {
  /** Le corps qui pré-remplit le formulaire. */
  corps: Partial<CorpsArticle>;
  /** L'acte de CRÉATION encore en file, dont la modification dépendra. */
  creationEnFile: string | null;
  /** L'état d'envoi de la dernière modification en file, s'il y en a une. */
  envoiModification: EtatEnvoi | undefined;
}

/**
 * Ce que le formulaire de modification doit montrer d'un article.
 *
 * ⚠ LA DERNIÈRE MODIFICATION EN FILE PRIME SUR LA FICHE : sans elle, corriger
 *   une seconde fois une faute de frappe repartirait de la valeur d'avant la
 *   première, et l'écraserait. Un article encore EN FILE (créé ici, pas encore
 *   descendu) se modifie aussi : on part de son corps de création.
 *
 * `null` quand l'article n'existe ni en base ni dans le journal.
 */
export async function articleAEditer(id: string): Promise<ArticleAEditer | null> {
  const [creations, modifications, [ligne]] = await Promise.all([
    enAttenteParType<Partial<CorpsArticle> & { id: string }>("product.create", { avecBloquees: true }),
    enAttenteParType<Partial<CorpsArticle> & { id: string }>("product.update", { avecBloquees: true }),
    db.select().from(products).where(eq(products.id, id)).limit(1),
  ]);
  const creation = creations.find((o) => o.payload.id === id) ?? null;
  // `enAttenteParType` rend par `seq` croissant : la dernière est la plus récente.
  const miennes = modifications.filter((o) => o.payload.id === id);
  const derniere = miennes[miennes.length - 1];

  const base: Partial<CorpsArticle> | null = ligne
    ? corpsDepuisLigne(ligne)
    : creation
      ? creation.payload
      : null;
  if (!base) return null;

  return {
    corps: derniere ? { ...base, ...derniere.payload } : base,
    creationEnFile: creation?.id ?? null,
    envoiModification: miennes.length
      ? pireEnvoi(miennes.map((o) => o.envoi))
      : undefined,
  };
}


/** Les articles qu'une recherche trouve HORS de l'entrepôt de la saisie. */
export interface ArticlesAilleurs {
  articles: { id: string; nom: string }[];
  total: number;
}

/**
 * Ce qu'une recherche bornée à un entrepôt aurait trouvé ailleurs.
 *
 * C'est ce qui distingue « aucun article ne s'appelle ainsi » (on propose de
 * le créer) de « il existe, mais pas ici » (on le dit, sans proposer un
 * doublon ; décision 20). Gestes en file compris : un article qu'on vient de
 * rendre disponible ici n'est plus « ailleurs ».
 */
export async function articlesAilleurs(
  terme: string,
  entrepot: string | null,
  limite = 5
): Promise<ArticlesAilleurs> {
  const motif = terme.trim();
  if (!entrepot || !motif || !(await assortimentTire())) return { articles: [], total: 0 };
  const m = `%${motif.toLowerCase()}%`;
  const { ajoutes, retires } = await gestesEnFile(entrepot);
  const filtre = and(
    eq(products.isActive, true),
    or(eq(products.isDeleted, false), isNull(products.isDeleted)),
    or(
      like(sql`lower(coalesce(${products.name}, ''))`, m),
      like(sql`lower(coalesce(${products.sku}, ''))`, m),
      like(sql`lower(coalesce(${products.barcode}, ''))`, m)
    ),
    not(conditionDisponibleOuEnFile(entrepot, ajoutes, retires))
  );
  const [lignes, [compte]] = await Promise.all([
    db
      .select({ id: products.id, nom: products.name })
      .from(products)
      .where(filtre)
      .orderBy(products.name)
      .limit(limite),
    db.select({ n: sql<number>`count(*)` }).from(products).where(filtre),
  ]);
  return { articles: lignes, total: Number(compte?.n ?? 0) };
}

/** Un article de l'assortiment d'un entrepôt, ou à y ajouter. */
export interface ArticleDeLEntrepot {
  id: string;
  nom: string;
  sku: string | null;
  image: string | null;
  /** Le stock de l'article DANS cet entrepôt, toutes lignes sommées ; `null` sans ligne. */
  quantite: number | null;
  reserve: number;
  /** « 12 bouteilles », ou `null` sans ligne de stock. */
  stockAffiche: string | null;
}

/**
 * Les articles d'un entrepôt : ceux qui y sont disponibles, ou ceux qu'on
 * peut y ajouter. Gestes encore en file compris (le dernier l'emporte), pour
 * qu'un ajout ou un retrait fait hors ligne se voie aussitôt.
 *
 * `null` tant que la table n'est pas tirée en entier : l'écran le dit plutôt
 * que d'annoncer un entrepôt vide.
 */
export async function articlesDeLEntrepot(
  entrepot: string,
  f: { mode: "disponibles" | "a_ajouter"; recherche?: string; limite?: number }
): Promise<{ elements: ArticleDeLEntrepot[]; total: number } | null> {
  if (!(await assortimentTire())) return null;
  const { ajoutes, retires } = await gestesEnFile(entrepot);
  const disponible = conditionDisponibleOuEnFile(entrepot, ajoutes, retires);

  const conditions = [
    or(eq(products.isDeleted, false), isNull(products.isDeleted))!,
    f.mode === "disponibles" ? disponible : not(disponible),
  ];
  // On n'ajoute qu'un article ACTIF ; un inactif déjà disponible reste listé.
  if (f.mode === "a_ajouter") conditions.push(eq(products.isActive, true));
  const motif = f.recherche?.trim();
  if (motif) {
    const m = `%${motif.toLowerCase()}%`;
    conditions.push(
      or(
        like(sql`lower(coalesce(${products.name}, ''))`, m),
        like(sql`lower(coalesce(${products.sku}, ''))`, m),
        like(sql`lower(coalesce(${products.barcode}, ''))`, m)
      )!
    );
  }
  const filtre = and(...conditions);

  const quantite = sql<number | null>`(select sum(cast(${stocks.quantity} as real)) from ${stocks} where ${stocks.productId} = ${products.id} and ${stocks.warehouseId} = ${entrepot})`;
  const reserve = sql<number | null>`(select sum(cast(${stocks.reservedQuantity} as real)) from ${stocks} where ${stocks.productId} = ${products.id} and ${stocks.warehouseId} = ${entrepot})`;

  const [lignes, [compte]] = await Promise.all([
    db
      .select({
        id: products.id,
        nom: products.name,
        sku: products.sku,
        image: imageArticle,
        unite: units.name,
        quantite,
        reserve,
      })
      .from(products)
      .leftJoin(units, eq(units.id, products.unitId))
      .leftJoin(pendingProductPhotos, photoEnAttente)
      .where(filtre)
      .orderBy(products.name)
      .limit(f.limite ?? 50),
    db.select({ n: sql<number>`count(*)` }).from(products).where(filtre),
  ]);

  return {
    elements: lignes.map((l) => {
      const q = l.quantite == null ? null : Number(l.quantite);
      return {
        id: l.id,
        nom: l.nom,
        sku: l.sku || null,
        image: l.image ?? null,
        quantite: q,
        reserve: Number(l.reserve ?? 0),
        stockAffiche: q == null ? null : formatUnitQuantity(q, l.unite ?? "unité"),
      };
    }),
    total: Number(compte?.n ?? 0),
  };
}
