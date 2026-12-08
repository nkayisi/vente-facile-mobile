/**
 * Le BÉNÉFICE BRUT, calculé sur le terminal comme le serveur le calcule.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UNE DÉPENSE NE TOUCHE JAMAIS LE BRUT.                                    │
 * │                                                                          │
 * │ BRUT = CA hors taxe net (`subtotal - discount_amount`, cagnotte comprise)│
 * │ − coût des articles vendus − part HT des retours + coût des articles     │
 * │ revenus en rayon. Toute vente émise compte, crédit compris               │
 * │ (`STATUTS_VENDUS`), au jour de la vente ; un retour au jour où il est    │
 * │ approuvé. C'est `apps/reports/benefice.py`, ligne pour ligne : le        │
 * │ tableau de bord du terminal doit donner le chiffre de l'onglet           │
 * │ « Bénéfices » du back-office, au sou.                                    │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ EN CENTIMES ENTIERS, ET LE DEMI LOIN DE ZÉRO.                            │
 * │                                                                          │
 * │ Le serveur arrondit le CA d'une vente une fois, au sou, demi loin de     │
 * │ zéro (`Round` de PostgreSQL, `ROUND_HALF_UP` de Python). Additionner des │
 * │ flottants laisserait des restes ; additionner des centimes entiers ne    │
 * │ le peut pas. La répartition par ligne retombe EXACTEMENT sur le CA de    │
 * │ la vente : le reste va à la dernière ligne, triées par identifiant.      │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * Module PUR : il ne lit pas la base, d'où ses tests.
 */

/** Toute vente émise : réglée, réglée en partie, ou à crédit sans acompte. */
export const STATUTS_VENDUS: readonly string[] = ["pending", "partially_paid", "completed"];

export function estVendue(
  statut: string | null | undefined,
  supprimee?: boolean | null
): boolean {
  return !supprimee && !!statut && STATUTS_VENDUS.includes(statut);
}

/**
 * Un montant en centimes entiers, le demi LOIN DE ZÉRO.
 *
 * ⚠ La garde de 1e-9 n'est pas décorative : `1.005 * 100` vaut
 * 100,49999999999999 en flottant, quand le serveur, en décimal exact,
 * arrondit 1,005 à 1,01.
 */
export function centimes(valeur: number): number {
  if (!Number.isFinite(valeur) || valeur === 0) return 0;
  const signe = valeur < 0 ? -1 : 1;
  return signe * Math.round(Math.abs(valeur) * 100 + 1e-9);
}

/** Au sou, le demi loin de zéro. */
export function sou(valeur: number): number {
  return centimes(valeur) / 100;
}

const nb = (v: string | number | null | undefined): number => {
  const n = typeof v === "string" ? parseFloat(v) : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Ce que le calcul lit d'une vente. */
export interface VenteChiffree {
  id: string;
  subtotal: string | number;
  discountAmount: string | number;
  exchangeRate: string | number;
  currency: string | null;
}

/** Ce que le calcul lit d'une ligne de vente. */
export interface LigneChiffree {
  id: string;
  saleId: string;
  productId: string | null;
  quantity: string | number;
  subtotal: string | number;
  discountAmount: string | number;
  priceCurrency: string | null;
  priceExchangeRate: string | number;
  /** Le coût figé sur la ligne (FIFO), zéro s'il n'y en a pas. */
  costPrice: string | number;
  /** Le prix d'achat du catalogue, repli quand la ligne n'en porte pas. */
  coutCatalogue: string | number | null;
}

/**
 * Le taux qui ramène une ligne en devise principale.
 *
 * ⚠ Les lignes d'avant la devise par ligne ont `price_currency` vide et un
 * taux de 1 : prendre `price_exchange_rate` sans condition diviserait leur
 * recette par deux mille huit cents.
 */
export function tauxDeLigne(ligne: LigneChiffree, vente: VenteChiffree): number {
  return tauxDUneLigne(
    ligne.priceCurrency,
    ligne.priceExchangeRate,
    vente.currency,
    vente.exchangeRate
  );
}

/** La même règle, pour un appelant qui ne tient que les quatre colonnes. */
export function tauxDUneLigne(
  deviseLigne: string | null | undefined,
  tauxLigne: string | number | null | undefined,
  deviseVente: string | null | undefined,
  tauxVente: string | number | null | undefined
): number {
  // Une devise de ligne vide (les lignes anciennes) se lit « celle de la
  // vente » : on ne fabrique pas de devise, on compare ce qui est écrit.
  const devise = deviseLigne?.trim();
  if (devise && devise !== deviseVente?.trim()) {
    const t = nb(tauxLigne);
    return t > 0 ? t : 1;
  }
  const t = nb(tauxVente);
  return t > 0 ? t : 1;
}

/** Le CA HT d'une vente en devise principale, en centimes. */
export function caHtEnCentimes(vente: VenteChiffree): number {
  const taux = nb(vente.exchangeRate);
  return centimes((nb(vente.subtotal) - nb(vente.discountAmount)) * (taux > 0 ? taux : 1));
}

function coutUnitaire(ligne: LigneChiffree): number {
  const fige = nb(ligne.costPrice);
  return fige > 0 ? fige : nb(ligne.coutCatalogue);
}

/** Le coût d'une ligne (ou d'une partie), en centimes. Jamais converti. */
export function coutEnCentimes(ligne: LigneChiffree, quantite?: number): number {
  return centimes((quantite ?? nb(ligne.quantity)) * coutUnitaire(ligne));
}

/** Une ligne sans aucun coût, ni figé ni au catalogue : le brut la surestime. */
export function sansCout(ligne: LigneChiffree): boolean {
  return coutUnitaire(ligne) <= 0;
}

/**
 * La recette HT de chaque ligne, en centimes, dont la somme égale le CA HT
 * de la vente. Au prorata de `subtotal - discount_amount` ramené par le taux
 * de la ligne ; à défaut de base, au prorata du sous-total, puis à parts égales.
 */
export function recettesHtParLigne(
  vente: VenteChiffree,
  lignes: readonly LigneChiffree[]
): Map<string, number> {
  const triees = [...lignes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const resultat = new Map<string, number>();
  if (triees.length === 0) return resultat;
  const cible = caHtEnCentimes(vente);

  let bases = triees.map(
    (l) => (nb(l.subtotal) - nb(l.discountAmount)) * tauxDeLigne(l, vente)
  );
  let somme = bases.reduce((s, b) => s + b, 0);
  if (somme <= 0) {
    bases = triees.map((l) => nb(l.subtotal) * tauxDeLigne(l, vente));
    somme = bases.reduce((s, b) => s + b, 0);
  }
  if (somme <= 0) {
    bases = triees.map(() => 1);
    somme = triees.length;
  }

  let cumul = 0;
  triees.forEach((l, i) => {
    if (i === triees.length - 1) {
      resultat.set(l.id, cible - cumul);
    } else {
      const part = centimes(((cible / 100) * bases[i]) / somme);
      cumul += part;
      resultat.set(l.id, part);
    }
  });
  return resultat;
}

/** Une ligne rendue par un retour approuvé dans la fenêtre. */
export interface LigneRendue {
  retourId: string;
  ligneOrigineId: string;
  quantite: string | number;
  remiseEnRayon: boolean;
}

export interface Retours {
  /** Part HT retirée du CA, en centimes. */
  caHt: number;
  /** Coût des articles revenus en rayon, en centimes. */
  coutRemis: number;
  nombre: number;
}

/**
 * Ce que les retours retirent du brut.
 *
 * La part retirée est la recette HT ALLOUÉE à la ligne d'origine, au prorata
 * de la quantité rendue - jamais le total de la ligne rendue, qui ignore
 * remises, cagnotte et taxe. Le coût ne revient que si la marchandise revient
 * EN RAYON : un article cassé reste une perte.
 */
export function detailDesRetours(
  rendues: readonly LigneRendue[],
  ventes: ReadonlyMap<string, VenteChiffree>,
  lignesParVente: ReadonlyMap<string, readonly LigneChiffree[]>
): Retours {
  const lignesParId = new Map<string, LigneChiffree>();
  const recettes = new Map<string, number>();
  for (const [venteId, lignes] of lignesParVente) {
    const vente = ventes.get(venteId);
    for (const l of lignes) lignesParId.set(l.id, l);
    if (vente) for (const [id, part] of recettesHtParLigne(vente, lignes)) recettes.set(id, part);
  }

  const retours = new Set<string>();
  let caHt = 0;
  let coutRemis = 0;
  for (const r of rendues) {
    const origine = lignesParId.get(r.ligneOrigineId);
    if (!origine) continue;
    const vendue = nb(origine.quantity);
    const rendue = nb(r.quantite);
    if (vendue <= 0 || rendue <= 0) continue;
    caHt += centimes(((recettes.get(origine.id) ?? 0) / 100) * (rendue / vendue));
    if (r.remiseEnRayon) coutRemis += coutEnCentimes(origine, rendue);
    retours.add(r.retourId);
  }
  return { caHt, coutRemis, nombre: retours.size };
}

export interface Brut {
  /** CA HT net des retours, en devise principale. */
  caNet: number;
  coutNet: number;
  brut: number;
  /** En pourcentage, `null` sans CA à rapporter. */
  marge: number | null;
}

/** Le brut à partir de ses composantes, toutes en centimes. */
export function brut(caVentes: number, coutVentes: number, retours: Retours): Brut {
  const caNet = caVentes - retours.caHt;
  const coutNet = coutVentes - retours.coutRemis;
  const benefice = caNet - coutNet;
  return {
    caNet: caNet / 100,
    coutNet: coutNet / 100,
    brut: benefice / 100,
    marge: caNet > 0 ? sou((benefice / caNet) * 100) : null,
  };
}

/** Un retour tel que le tirage le décrit. */
export interface RetourTire {
  id: string;
  status: string;
  isDeleted: boolean | null;
  approvedAt: Date | null;
  returnDate: Date | null;
  originalSaleId: string;
}

/** Une approbation de retour encore dans le journal. */
export interface ApprobationEnFile {
  retourId: string;
  /** L'heure du geste, que le serveur reprendra comme `approved_at`. */
  occurredAt: Date;
}

/**
 * Les retours qui retirent leur part du brut de la fenêtre `[debut, fin)`.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UN RETOUR COMPTE AU JOUR OÙ IL EST APPROUVÉ, PAS AU JOUR DE LA VENTE.    │
 * │                                                                          │
 * │ Le serveur lit `Coalesce(approved_at, return_date)` : un retour approuvé │
 * │ hier sur une vente du mois dernier retire sa part du brut d'hier, et les │
 * │ mois clos ne bougent pas.                                                │
 * │                                                                          │
 * │ Une approbation faite HORS LIGNE est dans le journal, pas dans la table :│
 * │ elle compte dès le geste, datée de `occurredAt` - l'heure que le serveur │
 * │ reprendra. Une ligne tirée déjà `completed` prime toujours : sans cela,  │
 * │ une approbation poussée puis ramenée par le tirage pendant qu'elle est   │
 * │ encore dans le journal compterait deux fois.                             │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
export function retoursDeLaFenetre(
  tires: readonly RetourTire[],
  enFile: readonly ApprobationEnFile[],
  debut: Date,
  fin: Date
): RetourTire[] {
  const dans = (d: Date | null): boolean => !!d && d >= debut && d < fin;
  const retenus = new Map<string, RetourTire>();
  const parId = new Map(tires.map((r) => [r.id, r]));

  for (const r of tires) {
    if (r.isDeleted || r.status !== "completed") continue;
    if (dans(r.approvedAt ?? r.returnDate)) retenus.set(r.id, r);
  }
  for (const a of enFile) {
    const r = parId.get(a.retourId);
    // Un retour que le tirage ne connaît pas encore n'a pas de lignes à lire ;
    // le serveur n'approuve qu'un BROUILLON (`approve_return`), donc un retour
    // rejeté ou déjà terminé ne gagne rien à une approbation en file.
    if (!r || r.isDeleted || r.status !== "draft") continue;
    if (dans(a.occurredAt)) retenus.set(r.id, r);
  }
  return [...retenus.values()];
}
