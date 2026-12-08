/**
 * Relevés du tableau de bord. Miroir de `app/dashboard/page.tsx`.
 *
 * **Chaque relevé se compare à la période PRÉCÉDENTE de même longueur**, comme
 * le back-office : « ↗ 100 % vs période précédente ». Une variation sans point
 * de comparaison ne dit rien.
 */
import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getPackaging } from "@vente-facile/core";

import { db } from "@/db/client";
import { imageArticle, pendingProductPhotos, photoEnAttente } from "@/data/image-article";
import { deviseOuPrincipale } from "./devise-principale";
import {
  customers,
  paymentMethods,
  payments,
  products,
  saleItems,
  saleReturnItems,
  saleReturns,
  sales,
  stocks,
  units,
} from "@/db/schema";
import { enAttenteParType } from "@/sync";
import {
  STATUTS_VENDUS,
  brut,
  caHtEnCentimes,
  centimes,
  coutEnCentimes,
  detailDesRetours,
  estVendue,
  retoursDeLaFenetre,
  sansCout,
  tauxDUneLigne,
  type LigneChiffree,
  type Retours,
  type VenteChiffree,
} from "@/features/tableau-de-bord/benefice";
import { ventesEnAttenteDetaillees } from "@/features/ventes/attente";
import {
  fusionnerVentesEnFile,
  retientVenteEnFile,
  type Fusion,
} from "@/features/tableau-de-bord/en-file";
import type {
  ContexteFile,
  FiltrePerimetre,
} from "@/features/perimetre/filtre-perimetre";
import { referencesDejaTirees } from "./deja-tirees";
import {
  cumulerProduits,
  libelleQuantite,
  type LigneVendue,
} from "@/features/tableau-de-bord/produits";
import {
  bornes,
  cleDeSeau,
  seauxDePeriode,
  type Periode,
} from "@/features/tableau-de-bord/series";
import { conditionEntrepot } from "@/data/perimetre-sql";

const nb = (v: string | null | undefined): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Un montant de vente ramené en DEVISE PRINCIPALE.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE TABLEAU DE BORD EST UN ÉCRAN EN DEVISE PRINCIPALE.                    │
 * │                                                                          │
 * │ Il ventilait par devise et offrait un sélecteur ; le back-office, lui,   │
 * │ additionnait les monnaies sans regarder. Aucune des deux lectures n'est  │
 * │ celle qu'attend le marchand : ses prix d'achat comme ses prix de vente   │
 * │ sont tenus en devise principale, et c'est dans cette monnaie qu'il juge  │
 * │ sa journée. Le livre de caisse RESTE multi-devise, lui : il rend la      │
 * │ réalité physique du tiroir, où les liasses ne se mélangent pas.          │
 * │                                                                          │
 * │ `exchange_rate` est le taux FIGÉ sur la vente (unités de principale pour │
 * │ une unité de la devise de facture). Jamais le taux du jour : un tableau  │
 * │ de bord dont les chiffres d'hier bougent avec le cours n'est pas         │
 * │ relisable, et le marchand ne saurait pas lequel croire. C'est aussi ce   │
 * │ que fait `primary_sum` côté serveur.                                     │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
const enPrincipale = (v: {
  total: string | null;
  exchangeRate: string | null;
}): number => {
  const taux = nb(v.exchangeRate);
  // Un taux nul ou absent vaudrait « montant à zéro » : sur une vente en devise
  // secondaire dont le taux n'aurait pas été enregistré, le chiffre d'affaires
  // perdrait la vente en silence. Le taux neutre laisse au moins le montant.
  return nb(v.total) * (taux > 0 ? taux : 1);
};

/**
 * `Periode` vit dans le module PUR `features/tableau-de-bord/series`, avec le
 * découpage qui la consomme. Elle est re-exportée ici pour que les écrans
 * gardent un seul import, et parce que ce fichier reste l'entrée du tableau
 * de bord.
 */
export type { Periode };

/**
 * Les bornes vivent dans le module PUR `features/tableau-de-bord/series`, avec
 * le découpage qui les consomme : c'est ce qui les rend testables sans ouvrir
 * la base, et elles doivent l'être - un décalage de bornes ne lève rien, il
 * fait simplement disparaître des ventes d'un écran.
 */
export { bornes };

/**
 * Libellés du sélecteur et de la ligne de sous-titre, repris du web.
 *
 * Ils NOMMENT la fenêtre glissante. « Mois » laissait entendre le mois
 * calendaire, et le marchand qui ne retrouvait pas ses ventes de la semaine
 * dans « Mois » y lisait une perte de données plutôt qu'un début de mois.
 */
export const LABELS_PERIODE: Record<Periode, { bouton: string; phrase: string }> = {
  day: { bouton: "Jour", phrase: "Aujourd'hui" },
  week: { bouton: "7 jours", phrase: "Les 7 derniers jours" },
  month: { bouton: "30 jours", phrase: "Les 30 derniers jours" },
  year: { bouton: "12 mois", phrase: "Les 12 derniers mois" },
};

/**
 * Les ventes du journal, prêtes à être fusionnées aux tables tirées.
 *
 * La mise en forme, les conversions et le dédoublonnage vivent dans le module
 * PUR `features/tableau-de-bord/en-file`, avec leurs tests. Ici on ne fait que
 * LIRE : le journal, les références déjà tirées, et le catalogue local d'où
 * viennent le facteur de conditionnement et le prix d'achat.
 */
/**
 * Les conditions SQL du périmètre sur `sales`.
 *
 * Rendues en TABLEAU pour se glisser dans un `and(...)` existant : la table
 * porte les deux colonnes en direct (`warehouse_id`, `sold_by_id`), aucune
 * jointure n'est donc nécessaire, et les listes `TABLES_*` n'ont pas à gagner
 * `registers` ni `register_sessions`.
 */
function conditionsDePerimetre(perimetre: FiltrePerimetre) {
  return [
    // Le défaut garde les ventes anciennes sans entrepôt, comme le serveur.
    conditionEntrepot(sales.warehouseId, perimetre, { inclureSansEntrepot: true }),
    perimetre.utilisateur ? eq(sales.soldById, perimetre.utilisateur) : undefined,
  ].filter(Boolean);
}

async function ventesEnFile(
  perimetre: FiltrePerimetre,
  file: ContexteFile
): Promise<Fusion> {
  const toutes = await ventesEnAttenteDetaillees();
  // On filtre AVANT la fusion : une passe au lieu de deux, et le
  // dédoublonnage se calcule alors sur la population réellement retenue.
  const attente = toutes.filter((v) => retientVenteEnFile(v, perimetre, file));
  if (attente.length === 0) return { ventes: [], lignes: [], reglements: [] };

  const dejaTirees = await referencesDejaTirees(attente.map((v) => v.reference));

  const facteurs = new Map<string, number | null>();
  const couts = new Map<string, number>();
  for (const p of await db
    .select({
      id: products.id,
      cost: products.costPrice,
      sellingMode: products.sellingMode,
      unitsPerPackage: products.unitsPerPackage,
    })
    .from(products)) {
    // Le facteur du catalogue est celui d'AUJOURD'HUI, là où une ligne tirée
    // porte celui qui était figé le jour de la vente. L'écart est nul ici : une
    // vente encore en file a été encaissée il y a quelques minutes ou quelques
    // heures, et le facteur n'a pas pu changer entre-temps sans que le stock du
    // comptoir change aussi. C'est la seule source disponible avant la poussée.
    facteurs.set(
      p.id,
      getPackaging({
        selling_mode: p.sellingMode,
        units_per_package: p.unitsPerPackage,
      })?.factor ?? null
    );
    couts.set(p.id, nb(p.cost));
  }

  return fusionnerVentesEnFile({ ventes: attente, dejaTirees, facteurs, couts });
}

export interface CarteReleve {
  /** Chiffre d'affaires de la période, FACTURÉ (taxe comprise), EN DEVISE PRINCIPALE. */
  ventes: number;
  variationVentes: number;
  clients: number;
  nouveauxClients: number;
  unitesVendues: number;
  variationUnites: number;
  /**
   * Bénéfice BRUT, en devise principale : CA hors taxe après retours, moins le
   * coût des articles vendus. Une dépense ne le touche jamais.
   */
  benefice: number;
  /** Marge brute en pourcentage du CA HT, ou `null` quand il n'y a rien à rapporter. */
  marge: number | null;
  /** Lignes vendues sans aucun prix d'achat : le brut les compte à coût nul. */
  lignesSansCout: number;
  /** Retours approuvés dans la période, retirés du brut. */
  retours: number;
}

const quantiteDe = (l: LigneChiffree): number => {
  const n = Number(l.quantity);
  return Number.isFinite(n) ? n : 0;
};

/** Recopie de `calc_variation` du serveur : sans précédent, 100 % ou 0. */
function variation(courant: number, precedent: number): number {
  if (!precedent) return courant ? 100 : 0;
  return Math.round(((courant - precedent) / precedent) * 1000) / 10;
}

/** Une ligne de vente tirée, avec le prix d'achat du catalogue en repli. */
async function lignesDesVentes(
  conditions: Parameters<typeof and>
): Promise<LigneChiffree[]> {
  return db
    .select({
      id: saleItems.id,
      saleId: saleItems.saleId,
      productId: saleItems.productId,
      quantity: saleItems.quantity,
      subtotal: saleItems.subtotal,
      discountAmount: saleItems.discountAmount,
      priceCurrency: saleItems.priceCurrency,
      priceExchangeRate: saleItems.priceExchangeRate,
      costPrice: saleItems.costPrice,
      coutCatalogue: products.costPrice,
    })
    .from(saleItems)
    .innerJoin(sales, eq(sales.id, saleItems.saleId))
    .leftJoin(products, eq(products.id, saleItems.productId))
    .where(and(...conditions));
}

/**
 * Les retours qui retirent leur part du brut de la période.
 *
 * Le retour suit le périmètre de sa VENTE D'ORIGINE, comme au serveur
 * (`original_sale__in=borner_ventes(...)`) : la vente doit être une vente
 * émise de ce périmètre, quelle que soit sa date.
 *
 * ⚠ Les approbations BLOQUÉES en sont, comme les ventes bloquées : le geste a
 * été fait au comptoir, la marchandise est revenue et l'argent est sorti.
 */
async function retoursDeLaPeriode(
  ventesDuPerimetre: ReadonlyMap<string, VenteChiffree>,
  debut: Date,
  fin: Date
): Promise<Retours> {
  const tires = (
    await db
      .select({
        id: saleReturns.id,
        status: saleReturns.status,
        isDeleted: saleReturns.isDeleted,
        approvedAt: saleReturns.approvedAt,
        returnDate: saleReturns.returnDate,
        originalSaleId: saleReturns.originalSaleId,
      })
      .from(saleReturns)
      // Seuls un retour approuvé, ou un brouillon dont l'approbation attend dans
      // le journal, retirent leur part : le reste de la table n'a rien à faire
      // ici, et cette lecture se refait à chaque tirage.
      .where(
        and(
          inArray(saleReturns.status, ["completed", "draft"]),
          eq(saleReturns.isDeleted, false)
        )
      )
  ).filter((r) => ventesDuPerimetre.has(r.originalSaleId));

  const enFile = (
    await enAttenteParType<{ sale_return?: string }>("sale_return.approve", {
      avecBloquees: true,
    })
  )
    .filter((o) => typeof o.payload.sale_return === "string")
    .map((o) => ({ retourId: o.payload.sale_return as string, occurredAt: o.occurredAt }));

  const retenus = retoursDeLaFenetre(tires, enFile, debut, fin);
  if (retenus.length === 0) return { caHt: 0, coutRemis: 0, nombre: 0 };

  const rendues = await db
    .select({
      retourId: saleReturnItems.saleReturnId,
      ligneOrigineId: saleReturnItems.originalItemId,
      quantite: saleReturnItems.quantity,
      remiseEnRayon: saleReturnItems.restock,
    })
    .from(saleReturnItems)
    .where(inArray(saleReturnItems.saleReturnId, retenus.map((r) => r.id)));

  const idsOrigine = [...new Set(retenus.map((r) => r.originalSaleId))];
  const lignesParVente = new Map<string, LigneChiffree[]>();
  for (const l of await lignesDesVentes([inArray(saleItems.saleId, idsOrigine)])) {
    const liste = lignesParVente.get(l.saleId) ?? [];
    liste.push(l);
    lignesParVente.set(l.saleId, liste);
  }
  return detailDesRetours(
    rendues.map((r) => ({ ...r, remiseEnRayon: !!r.remiseEnRayon })),
    ventesDuPerimetre,
    lignesParVente
  );
}

export async function relevesTableauDeBord(
  p: Periode,
  perimetre: FiltrePerimetre,
  file: ContexteFile
): Promise<CarteReleve> {
  const { debut, fin, debutPrecedent, finPrecedent } = bornes(p);

  // ┌──────────────────────────────────────────────────────────────────────────┐
  // │ TOUTE VENTE ÉMISE COMPTE, CRÉDIT COMPRIS.                               │
  // │                                                                          │
  // │ Le tableau de bord ne comptait que les ventes RÉGLÉES : une vente à      │
  // │ crédit n'entrait ni dans le chiffre d'affaires ni dans le bénéfice, et   │
  // │ les Rapports, eux, la comptaient. Le même mot désignait deux chiffres.   │
  // │ `STATUTS_VENDUS` est la liste du serveur (`apps/reports/benefice.py`).   │
  // └──────────────────────────────────────────────────────────────────────────┘
  const toutes = await db
    .select({
      id: sales.id,
      total: sales.total,
      subtotal: sales.subtotal,
      discountAmount: sales.discountAmount,
      currency: sales.currency,
      exchangeRate: sales.exchangeRate,
      saleDate: sales.saleDate,
      status: sales.status,
      isDeleted: sales.isDeleted,
    })
    .from(sales)
    .where(and(...conditionsDePerimetre(perimetre)));
  const vendues = toutes.filter((v) => estVendue(v.status, v.isDeleted) && v.saleDate);
  const dansPeriode = vendues.filter((v) => v.saleDate! >= debut && v.saleDate! < fin);
  const avant = vendues.filter(
    (v) => v.saleDate! >= debutPrecedent && v.saleDate! < finPrecedent
  );

  const enFile = await ventesEnFile(perimetre, file);
  const fileVendues = enFile.ventes.filter((v) => estVendue(v.status) && v.date);
  const filePeriode = fileVendues.filter((v) => v.date! >= debut && v.date! < fin);
  const fileAvant = fileVendues.filter(
    (v) => v.date! >= debutPrecedent && v.date! < finPrecedent
  );

  // La carte « Ventes » reste le FACTURÉ, taxe comprise, comme au serveur.
  // Une vente du journal au ticket introuvable n'y entre pour rien : `null` se
  // lit inconnu, jamais zéro.
  const facture = (tirees: typeof vendues, deFile: typeof fileVendues): number =>
    tirees.reduce((s, v) => s + enPrincipale(v), 0) +
    deFile.reduce((s, v) => s + (v.totalPrincipal ?? 0), 0);
  const totalPeriode = facture(dansPeriode, filePeriode);
  const totalAvant = facture(avant, fileAvant);

  // Les lignes des deux fenêtres, en une lecture bornée par SQL : charger toute
  // la table pour filtrer en JavaScript coûtait une ligne par article vendu
  // depuis l'ouverture de la boutique.
  const lignes = await lignesDesVentes([
    inArray(sales.status, [...STATUTS_VENDUS]),
    eq(sales.isDeleted, false),
    gte(sales.saleDate, debutPrecedent),
    lt(sales.saleDate, fin),
    ...conditionsDePerimetre(perimetre),
  ]);
  const idsPeriode = new Set(dansPeriode.map((v) => v.id));
  const idsAvant = new Set(avant.map((v) => v.id));

  let unites = 0;
  let unitesAvant = 0;
  let coutVentes = 0;
  let lignesSansCout = 0;
  for (const l of lignes) {
    if (idsPeriode.has(l.saleId)) {
      unites += quantiteDe(l);
      // ┌──────────────────────────────────────────────────────────────────┐
      // │ LE COÛT N'EST PAS CONVERTI, ET C'EST VOLONTAIRE.                 │
      // │                                                                  │
      // │ `cost_price` vient du catalogue, qui n'a pas de devise : il est  │
      // │ DÉJÀ en principale. Une ligne sans coût figé prend le prix       │
      // │ d'achat du catalogue, comme `effective_unit_cost` du serveur.    │
      // └──────────────────────────────────────────────────────────────────┘
      coutVentes += coutEnCentimes(l);
      if (sansCout(l)) lignesSansCout += 1;
    } else if (idsAvant.has(l.saleId)) {
      unitesAvant += quantiteDe(l);
    }
  }
  const caVentes = dansPeriode.reduce((s, v) => s + caHtEnCentimes(v), 0);

  // ┌──────────────────────────────────────────────────────────────────────────┐
  // │ UN MONTANT INCONNU N'ENTRE NI EN RECETTE NI EN COÛT.                    │
  // │                                                                          │
  // │ Une vente du journal dont le ticket est introuvable a des unités         │
  // │ CERTAINES - elles viennent du corps de l'opération - mais une recette    │
  // │ inconnue. Compter son coût sans sa recette ferait plonger le bénéfice    │
  // │ d'un montant que rien à l'écran n'explique. Ses unités comptent, son     │
  // │ argent non.                                                              │
  // └──────────────────────────────────────────────────────────────────────────┘
  const fileChiffrables = new Set(
    filePeriode.filter((v) => v.htPrincipal !== null).map((v) => v.id)
  );
  const idsFilePeriode = new Set(filePeriode.map((v) => v.id));
  const idsFileAvant = new Set(fileAvant.map((v) => v.id));
  const caFile = filePeriode.reduce((s, v) => s + centimes(v.htPrincipal ?? 0), 0);
  for (const l of enFile.lignes) {
    if (idsFilePeriode.has(l.saleId)) {
      unites += l.quantite;
      if (fileChiffrables.has(l.saleId)) {
        // Le coût du journal vient du catalogue local, DÉJÀ multiplié par la
        // quantité : une vente en file n'a pas encore de coût figé.
        coutVentes += centimes(l.cout);
        if (l.quantite > 0 && l.cout <= 0) lignesSansCout += 1;
      }
    } else if (idsFileAvant.has(l.saleId)) {
      unitesAvant += l.quantite;
    }
  }

  const ventesChiffrees = new Map<string, VenteChiffree>(vendues.map((v) => [v.id, v]));
  const retours = await retoursDeLaPeriode(ventesChiffrees, debut, fin);
  const b = brut(caVentes + caFile, coutVentes, retours);

  const tousClients = await db
    .select({ id: customers.id, createdAt: customers.createdAt })
    .from(customers);
  const nouveaux = tousClients.filter(
    (c) => c.createdAt && c.createdAt >= debut && c.createdAt < fin
  );

  return {
    ventes: totalPeriode,
    variationVentes: variation(totalPeriode, totalAvant),
    clients: tousClients.length,
    nouveauxClients: nouveaux.length,
    unitesVendues: unites,
    variationUnites: variation(unites, unitesAvant),
    benefice: b.brut,
    // La marge est un RAPPORT au CA HT net : sans lui, elle ne se rattache à
    // rien et un « 0 % » se lirait comme une vente à perte.
    marge: b.marge,
    lignesSansCout,
    retours: retours.nombre,
  };
}

// ===========================================================================
// LES GRAPHIQUES ET LES TABLEAUX DU BAS
//
// Tout est calculé LOCALEMENT, sur les tables tirées : le tableau de bord doit
// s'ouvrir hors ligne, c'est le premier écran que le marchand regarde le matin.
// Les définitions suivent celles du serveur (`organizations/views.py::dashboard`)
// pour que le terminal et le back-office ne donnent jamais deux chiffres pour
// le même établissement.
// ===========================================================================

export interface PointSerie {
  label: string;
  valeur: number;
}

export interface TranchePaiement {
  nom: string;
  /** Montant en devise principale : c'est lui qui donne la part. */
  montant: number;
  nombre: number;
}

export interface TrancheDevise {
  /** Code de la devise du BILLET reçu. */
  code: string;
  /** Montant tel que le caissier l'a compté, dans cette devise. */
  natif: number;
  /** Le même, ramené en devise principale. */
  principal: number;
  nombre: number;
}

export interface GraphesTableauDeBord {
  evolution: PointSerie[];
  /** Encaissements par DEVISE du billet reçu. */
  devises: TrancheDevise[];
  /** Les mêmes encaissements, par moyen de paiement, en principale. */
  paiements: TranchePaiement[];
  /** Total encaissé sur la période, en devise principale. */
  totalEncaisse: number;
  /** Total facturé sur la période, en devise principale. */
  totalVendu: number;
}

/**
 * L'évolution des ventes et la répartition des encaissements, EN PRINCIPALE.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ L'ANNEAU VENTILE PAR DEVISE, PAS PAR MOYEN DE PAIEMENT.                 │
 * │                                                                          │
 * │ Sur un écran tout entier converti, la question qui reste est « en quelle │
 * │ monnaie l'argent est entré », et elle ne se lit nulle part ailleurs. La  │
 * │ PART se calcule sur le montant converti - sans quoi 7 728 FC et          │
 * │ 132 775 $ ne seraient pas comparables et l'anneau mentirait - mais la    │
 * │ légende porte AUSSI le montant natif, qui est celui que le caissier a    │
 * │ compté dans son tiroir.                                                  │
 * │                                                                          │
 * │ Les moyens de paiement restent servis, en second plan : même contenu     │
 * │ qu'avant, rangé au rang qui est désormais le sien.                       │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * **L'évolution et l'anneau ne parlent pas de la même chose** : la première
 * suit la FACTURE, le second le BILLET reçu. Une vente libellée en dollars peut
 * être réglée en francs, et les deux lectures sont justes. L'écran écrit donc
 * « facturé » d'un côté, « encaissé » de l'autre.
 */
export async function graphesTableauDeBord(
  p: Periode,
  perimetre: FiltrePerimetre,
  file: ContexteFile
): Promise<GraphesTableauDeBord> {
  const { debut, fin } = bornes(p);
  const dansLaPeriode = and(
    inArray(sales.status, [...STATUTS_VENDUS]),
    eq(sales.isDeleted, false),
    gte(sales.saleDate, debut),
    lt(sales.saleDate, fin),
    ...conditionsDePerimetre(perimetre)
  );

  // La courbe compte les ventes du JOURNAL comme les autres : sans elles, une
  // journée encaissée hors ligne dessine un zéro, ce qui se lit comme un
  // effondrement et non comme un retard de synchronisation.
  const enFile = await ventesEnFile(perimetre, file);
  const lignesVentes = [
    ...(await db
      .select({
        total: sales.total,
        exchangeRate: sales.exchangeRate,
        date: sales.saleDate,
      })
      .from(sales)
      .where(dansLaPeriode)),
    ...enFile.ventes
      .filter((v) => estVendue(v.status) && v.date && v.date >= debut && v.date < fin)
      .map((v) => ({
        // Déjà en principale, d'où le taux neutre : voir `duJournal` plus haut.
        total: v.totalPrincipal === null ? null : String(v.totalPrincipal),
        exchangeRate: "1",
        date: v.date,
      })),
  ];

  // Les seaux VIDES sont posés d'abord : une journée sans vente doit se voir
  // comme un zéro, pas disparaître de l'axe. Voir `features/tableau-de-bord/series`.
  const seaux = seauxDePeriode(p, debut, fin);
  const par = new Map(seaux.map((s) => [s.cle, 0]));
  let totalVendu = 0;
  for (const l of lignesVentes) {
    if (!l.date) continue;
    const cle = cleDeSeau(l.date, p);
    if (!par.has(cle)) continue;
    const v = enPrincipale(l);
    par.set(cle, (par.get(cle) as number) + v);
    totalVendu += v;
  }

  const lignesPaiements = await db
    .select({
      montant: payments.amount,
      remis: payments.tenderedAmount,
      devise: payments.currency,
      // ┌──────────────────────────────────────────────────────────────────┐
      // │ `payments.amount` EST DÉJÀ DANS LA DEVISE DE LA VENTE.           │
      // │                                                                  │
      // │ Ce n'est PAS le billet reçu : celui-là est `tendered_amount`,    │
      // │ exprimé dans `payments.currency`. Le taux qui ramène un règlement │
      // │ en principale est donc celui de la VENTE, pas celui du règlement │
      // │ (qui, lui, convertit le billet vers la facture).                 │
      // └──────────────────────────────────────────────────────────────────┘
      tauxVente: sales.exchangeRate,
      nom: paymentMethods.name,
    })
    .from(payments)
    .innerJoin(sales, eq(sales.id, payments.saleId))
    .leftJoin(paymentMethods, eq(paymentMethods.id, payments.paymentMethodId))
    .where(and(dansLaPeriode, eq(payments.status, "completed")));

  // ┌──────────────────────────────────────────────────────────────────────────┐
  // │ LES RÈGLEMENTS DU JOURNAL EN SONT, SINON DEUX CARTES SE CONTREDISENT.   │
  // │                                                                          │
  // │ `payments` est une table TIRÉE : une vente encaissée hors ligne n'y a    │
  // │ aucune ligne. La courbe « facturé » comptait donc la vente et l'anneau   │
  // │ « encaissé » l'ignorait, sur le même écran, après le même geste. Le      │
  // │ marchand lisait deux chiffres pour une seule journée sans rien pour      │
  // │ trancher.                                                                │
  // │                                                                          │
  // │ Le nom du moyen se joint par son identifiant : le corps de l'opération   │
  // │ le nomme, comme le serializer l'attend, et le catalogue local en donne   │
  // │ le libellé.                                                              │
  // └──────────────────────────────────────────────────────────────────────────┘
  const nomsDesMoyens = new Map<string, string>();
  for (const m of await db
    .select({ id: paymentMethods.id, nom: paymentMethods.name })
    .from(paymentMethods)) {
    nomsDesMoyens.set(m.id, m.nom);
  }
  const ventesRetenues = new Set(
    enFile.ventes
      .filter((v) => estVendue(v.status) && v.date && v.date >= debut && v.date < fin)
      .map((v) => v.id)
  );
  const reglementsEnFile = enFile.reglements
    .filter((r) => ventesRetenues.has(r.saleId))
    .map((r) => ({
      montant: null,
      remis: String(r.natif),
      devise: r.devise,
      tauxVente: null,
      nom: r.methodeId ? (nomsDesMoyens.get(r.methodeId) ?? null) : null,
      // Déjà ramené en principale par les DEUX taux figés de l'opération, celui
      // du règlement puis celui de la vente. Voir `en-file.ts`.
      principalDejaCalcule: r.principal,
    }));

  const parMoyen = new Map<string, TranchePaiement>();
  const parDevise = new Map<string, TrancheDevise>();
  let totalEncaisse = 0;
  for (const l of [
    ...lignesPaiements.map((l) => ({ ...l, principalDejaCalcule: null as number | null })),
    ...reglementsEnFile,
  ]) {
    const principal =
      l.principalDejaCalcule ??
      enPrincipale({ total: l.montant, exchangeRate: l.tauxVente });

    // « Non défini » est le libellé du serveur pour un règlement dont la
    // méthode a été supprimée. Le taire ferait manquer de l'argent à l'anneau.
    const nom = l.nom ?? "Non défini";
    const t = parMoyen.get(nom) ?? { nom, montant: 0, nombre: 0 };
    t.montant += principal;
    t.nombre += 1;
    parMoyen.set(nom, t);

    const code = deviseOuPrincipale(l.devise);
    const d = parDevise.get(code) ?? { code, natif: 0, principal: 0, nombre: 0 };
    // `tendered_amount` est nullable pour compatibilité : les anciennes lignes
    // mono-devise sont backfillées à `amount`, et le repli n'est juste que dans
    // ce cas précis, devise du règlement égale à celle de la vente.
    d.natif += nb(l.remis ?? l.montant);
    d.principal += principal;
    d.nombre += 1;
    parDevise.set(code, d);

    totalEncaisse += principal;
  }

  return {
    evolution: seaux.map((s) => ({
      label: s.label,
      valeur: par.get(s.cle) as number,
    })),
    devises: [...parDevise.values()]
      .filter((d) => d.code)
      .sort((a, b) => b.principal - a.principal),
    paiements: [...parMoyen.values()].sort((a, b) => b.montant - a.montant),
    totalEncaisse,
    totalVendu,
  };
}

export interface ProduitVendu {
  id: string;
  nom: string;
  sku: string;
  /** La photo de l'article (`data/image-article.ts`), ou `null`. */
  image: string | null;
  /** Quantité totale, en unité de détail. */
  quantite: number;
  /** « 3 casiers + 7 bouteilles », ou « 24 bouteilles » sans conditionnement. */
  rendu: string;
  /** Non nul : le rendu est ventilé, et le total brut mérite d'être rappelé. */
  facteur: number | null;
  /** Recette, EN DEVISE PRINCIPALE, au taux figé sur chaque vente. */
  revenus: number;
}

/**
 * Les produits les plus vendus de la période. Miroir de `_dashboard_top_product`.
 *
 * **Le partage gros/détail vient des CONTENANTS RÉELLEMENT FACTURÉS**, jamais
 * d'une division du total au facteur du jour : cinq casiers plus cent vingt
 * bouteilles ne se relisent pas « dix casiers », et le facteur d'un produit a
 * pu changer depuis la vente. C'est la règle posée dans tout le stock, et le
 * serveur l'applique ici de la même façon.
 */
export async function topProduits(
  p: Periode,
  perimetre: FiltrePerimetre,
  file: ContexteFile,
  limite = 10
): Promise<ProduitVendu[]> {
  const { debut, fin } = bornes(p);
  const uniteDetail = alias(units, "unite_detail");
  const uniteContenant = alias(units, "unite_contenant");

  const lignes = await db
    .select({
      produitId: products.id,
      nom: products.name,
      image: imageArticle,
      sku: products.sku,
      sellingMode: products.sellingMode,
      unitsPerPackage: products.unitsPerPackage,
      unite: uniteDetail.name,
      uniteContenant: uniteContenant.name,
      quantity: saleItems.quantity,
      packageQuantity: saleItems.packageQuantity,
      packagingFactor: saleItems.packagingFactor,
      total: saleItems.total,
      deviseLigne: saleItems.priceCurrency,
      tauxLigne: saleItems.priceExchangeRate,
      deviseVente: sales.currency,
      tauxVente: sales.exchangeRate,
    })
    .from(saleItems)
    .innerJoin(sales, eq(sales.id, saleItems.saleId))
    .innerJoin(products, eq(products.id, saleItems.productId))
    .leftJoin(pendingProductPhotos, photoEnAttente)
    .leftJoin(uniteDetail, eq(uniteDetail.id, products.unitId))
    .leftJoin(uniteContenant, eq(uniteContenant.id, products.packagingUnitId))
    .where(
      and(
        inArray(sales.status, [...STATUTS_VENDUS]),
        eq(sales.isDeleted, false),
        gte(sales.saleDate, debut),
        lt(sales.saleDate, fin),
        ...conditionsDePerimetre(perimetre)
      )
    );

  // Le conditionnement est celui du PRODUIT (le nom du contenant vient du
  // catalogue) ; le facteur qui découpe, lui, est celui figé sur chaque LIGNE.
  const conditionnements = new Map<string, ReturnType<typeof getPackaging>>();
  const unites = new Map<string, string | null>();
  const images = new Map<string, string | null>();
  const brutes: LigneVendue[] = lignes.map((l) => {
    if (!conditionnements.has(l.produitId)) {
      unites.set(l.produitId, l.unite);
      images.set(l.produitId, l.image ?? null);
      conditionnements.set(
        l.produitId,
        getPackaging({
          selling_mode: l.sellingMode,
          units_per_package: l.unitsPerPackage,
          unit_name: l.unite,
          packaging_unit_name: l.uniteContenant,
        })
      );
    }
    return {
      produitId: l.produitId,
      nom: l.nom,
      sku: l.sku,
      quantite: nb(l.quantity),
      contenants: nb(l.packageQuantity),
      facteurLigne: l.packagingFactor ?? null,
      total: nb(l.total),
      // Le taux de la LIGNE, comme `taux_de_ligne_expr` du serveur : une ligne
      // annoncée dans une autre devise que sa facture porte le sien.
      tauxVente: tauxDUneLigne(l.deviseLigne, l.tauxLigne, l.deviseVente, l.tauxVente),
    };
  });

  // ┌──────────────────────────────────────────────────────────────────────────┐
  // │ LES VENTES DU JOURNAL COMPTENT ICI AUSSI.                               │
  // │                                                                          │
  // │ `sale_items` est une table TIRÉE : après une journée hors ligne, la      │
  // │ section restait vide pendant que le chiffre d'affaires, lui, bougeait.   │
  // │ Un « aucun produit vendu » sous une recette non nulle se lit comme une   │
  // │ panne, pas comme un retard de synchronisation.                           │
  // │                                                                          │
  // │ Le nom et le conditionnement viennent du catalogue local ; le facteur    │
  // │ est celui d'aujourd'hui, et non celui figé sur la ligne, parce qu'une    │
  // │ vente en file n'a pas encore de ligne serveur. Voir `ventesEnFile`.      │
  // └──────────────────────────────────────────────────────────────────────────┘
  const enFile = await ventesEnFile(perimetre, file);
  const idsRetenus = new Set(
    enFile.ventes
      .filter((v) => estVendue(v.status) && v.date && v.date >= debut && v.date < fin)
      .map((v) => v.id)
  );
  const lignesEnFile = enFile.lignes.filter(
    (l) => idsRetenus.has(l.saleId) && l.produitId
  );

  if (lignesEnFile.length > 0) {
    const ids = [...new Set(lignesEnFile.map((l) => l.produitId as string))];
    const fiches = await db
      .select({
        id: products.id,
        nom: products.name,
        sku: products.sku,
        sellingMode: products.sellingMode,
        unitsPerPackage: products.unitsPerPackage,
        unite: uniteDetail.name,
        uniteContenant: uniteContenant.name,
      })
      .from(products)
      .leftJoin(uniteDetail, eq(uniteDetail.id, products.unitId))
      .leftJoin(uniteContenant, eq(uniteContenant.id, products.packagingUnitId))
      .where(inArray(products.id, ids));

    const parId = new Map(fiches.map((f) => [f.id, f]));
    for (const l of lignesEnFile) {
      const f = parId.get(l.produitId as string);
      if (!f) continue;
      if (!conditionnements.has(f.id)) {
        unites.set(f.id, f.unite);
        conditionnements.set(
          f.id,
          getPackaging({
            selling_mode: f.sellingMode,
            units_per_package: f.unitsPerPackage,
            unit_name: f.unite,
            packaging_unit_name: f.uniteContenant,
          })
        );
      }
      brutes.push({
        produitId: f.id,
        nom: f.nom,
        sku: f.sku,
        quantite: l.quantite,
        contenants: l.contenants,
        facteurLigne: conditionnements.get(f.id)?.factor ?? null,
        // Déjà en principale, d'où le taux neutre. `null` - ticket introuvable -
        // ne fabrique pas de recette : la quantité, elle, est certaine, elle
        // vient du corps de l'opération.
        total: l.revenuPrincipal ?? 0,
        tauxVente: 1,
      });
    }
  }

  return cumulerProduits(brutes)
    .slice(0, limite)
    .map((c) => {
      const cond = conditionnements.get(c.id) ?? null;
      return {
        id: c.id,
        nom: c.nom,
        sku: c.sku,
        image: images.get(c.id) ?? null,
        quantite: c.quantite,
        rendu: libelleQuantite(cond, unites.get(c.id) ?? null, c),
        // Le facteur est rendu DÈS QU'IL EXISTE, que le partage vienne des
        // contenants facturés ou d'une division du total : c'est lui qui
        // autorise l'écran à rappeler « N au total » sous la lecture en
        // contenants, et c'est ce que le serveur met dans sa réponse.
        facteur: cond?.factor ?? null,
        revenus: c.revenus,
      };
    });
}

export interface ReleveInventaire {
  /** Produits au seuil de réassort ou en dessous. */
  stockBas: number;
  /** Valeur d'achat du stock, dans la devise de tenue des coûts. */
  valeurStock: number;
}

/**
 * Les deux relevés d'inventaire du web.
 *
 * **Les deux périmètres DIFFÈRENT, et c'est le serveur qui en décide ainsi** :
 * le comptage des stocks bas ne retient que les produits SUIVIS en inventaire,
 * la valorisation prend tout ce qui n'est pas supprimé. Les aligner « pour
 * faire propre » ferait diverger le terminal du back-office.
 *
 * La valorisation suit `Stock.unit_cost_expression()` : le coût moyen s'il est
 * renseigné, sinon le prix d'achat du catalogue. Cette règle avait trois
 * écritures côté serveur, et le même stock s'affichait à deux valeurs selon
 * l'écran ouvert ; il n'y en a plus qu'une, et c'est celle-ci que l'on suit.
 */
/**
 * ⚠ ENTREPÔT SEUL. Un stock est un ÉTAT, pas un acte : filtrer par utilisateur
 * n'a pas de sens et viderait une carte que le marchand lit ailleurs. L'écran
 * le DIT plutôt que d'afficher zéro.
 */
export async function releveInventaire(
  perimetre: FiltrePerimetre
): Promise<ReleveInventaire> {
  const lignes = await db
    .select({
      quantity: stocks.quantity,
      avgCost: stocks.avgCost,
      costPrice: products.costPrice,
      reorderPoint: products.reorderPoint,
      trackInventory: products.trackInventory,
    })
    .from(stocks)
    .innerJoin(products, eq(products.id, stocks.productId))
    .where(
      and(
        eq(products.isDeleted, false),
        // Entrepôt SEUL : un stock est un état, pas un acte. `perimetre.utilisateur`
        // est ignoré ici, et l'écran le DIT - vider une carte que le marchand
        // lit ailleurs est pire que de l'expliquer.
        conditionEntrepot(stocks.warehouseId, perimetre)
      )
    );

  let stockBas = 0;
  let valeurStock = 0;
  for (const l of lignes) {
    const quantite = nb(l.quantity);
    const moyen = nb(l.avgCost);
    valeurStock += quantite * (moyen > 0 ? moyen : nb(l.costPrice));
    if (l.trackInventory && quantite <= Number(l.reorderPoint ?? 0)) stockBas += 1;
  }
  return { stockBas, valeurStock };
}
