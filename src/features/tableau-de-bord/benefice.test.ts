/**
 * Les MÊMES cas que `backend/apps/reports/tests/test_benefice.py` : le
 * tableau de bord du terminal et l'onglet « Bénéfices » du back-office doivent
 * dire le même chiffre, au sou.
 */
import {
  brut,
  caHtEnCentimes,
  centimes,
  coutEnCentimes,
  detailDesRetours,
  estVendue,
  recettesHtParLigne,
  retoursDeLaFenetre,
  sansCout,
  type RetourTire,
  type LigneChiffree,
  type VenteChiffree,
} from "./benefice";

const vente = (v: Partial<VenteChiffree> = {}): VenteChiffree => ({
  id: "v1",
  subtotal: "200.00",
  discountAmount: "20.00",
  exchangeRate: "1",
  currency: "CDF",
  ...v,
});

const ligne = (l: Partial<LigneChiffree> & { id: string }): LigneChiffree => ({
  saleId: "v1",
  productId: "p",
  quantity: "1",
  subtotal: "100.00",
  discountAmount: "0",
  priceCurrency: "",
  priceExchangeRate: "1",
  costPrice: "0",
  coutCatalogue: "0",
  ...l,
});

describe("le bénéfice brut du terminal", () => {
  it("compte toute vente émise, crédit compris", () => {
    expect(estVendue("pending")).toBe(true);
    expect(estVendue("partially_paid")).toBe(true);
    expect(estVendue("completed")).toBe(true);
    expect(estVendue("draft")).toBe(false);
    expect(estVendue("cancelled")).toBe(false);
    expect(estVendue("completed", true)).toBe(false);
  });

  it("arrondit le demi loin de zéro, comme PostgreSQL", () => {
    // 1,25 × 0,5 = 0,625 : 0,63 et jamais 0,62.
    expect(caHtEnCentimes(vente({ subtotal: "1.25", discountAmount: "0", exchangeRate: "0.5" }))).toBe(63);
    // 2,01 × 0,5 = 1,005, que le flottant écrit 1,00499999… : 1,01 quand même.
    expect(caHtEnCentimes(vente({ subtotal: "2.01", discountAmount: "0", exchangeRate: "0.5" }))).toBe(101);
    expect(centimes(-0.625)).toBe(-63);
  });

  it("répartit la remise globale au prorata, et la somme retombe sur le CA", () => {
    const parts = recettesHtParLigne(vente(), [ligne({ id: "a" }), ligne({ id: "b" })]);
    expect([...parts.values()]).toEqual([9000, 9000]);
  });

  it("met le reste d'arrondi sur la DERNIÈRE ligne, triées par identifiant", () => {
    const v = vente({ subtotal: "300.00", discountAmount: "200.00" });
    const parts = recettesHtParLigne(v, [ligne({ id: "c" }), ligne({ id: "a" }), ligne({ id: "b" })]);
    expect(parts.get("a")).toBe(3333);
    expect(parts.get("b")).toBe(3333);
    expect(parts.get("c")).toBe(3334);
  });

  it("ramène chaque ligne par SON taux, et une ligne ancienne par celui de la vente", () => {
    // Facture en dollars (1 USD = 2 800 FC) : l'huile annoncée 2 800 FC, le
    // savon ligne ancienne à 1 USD. Chacune vaut 2 800 FC.
    const v = vente({ subtotal: "2", discountAmount: "0", exchangeRate: "2800", currency: "USD" });
    const parts = recettesHtParLigne(v, [
      ligne({ id: "huile", subtotal: "2800", priceCurrency: "CDF", priceExchangeRate: "1" }),
      ligne({ id: "savon", subtotal: "1", priceCurrency: "", priceExchangeRate: "1" }),
    ]);
    expect(parts.get("huile")).toBe(280000);
    expect(parts.get("savon")).toBe(280000);
  });

  it("prend le coût figé, sinon celui du catalogue, et compte les lignes sans coût", () => {
    expect(coutEnCentimes(ligne({ id: "a", quantity: "2", costPrice: "7" }))).toBe(1400);
    expect(coutEnCentimes(ligne({ id: "a", quantity: "2", costPrice: "0", coutCatalogue: "10" }))).toBe(2000);
    expect(sansCout(ligne({ id: "a", costPrice: "0", coutCatalogue: null }))).toBe(true);
  });

  describe("les retours", () => {
    // 2 savons à 50 et 1 huile à 100, remise globale 20 : CA HT 180, 90 / 90.
    const v = vente();
    const savon = ligne({ id: "savon", quantity: "2", coutCatalogue: "10" });
    const huile = ligne({ id: "huile", quantity: "1", coutCatalogue: "20" });
    const ventes = new Map([["v1", v]]);
    const lignes = new Map([["v1", [savon, huile]]]);

    it("retire la part HT allouée et le coût remis en rayon", () => {
      const r = detailDesRetours(
        [{ retourId: "r1", ligneOrigineId: "savon", quantite: "1", remiseEnRayon: true }],
        ventes,
        lignes
      );
      expect(r).toEqual({ caHt: 4500, coutRemis: 1000, nombre: 1 });
      const b = brut(18000, 4000, r);
      expect(b.brut).toBe(105);
      expect(b.caNet).toBe(135);
      expect(b.marge).toBe(77.78);
    });

    it("un article cassé garde son coût", () => {
      const r = detailDesRetours(
        [{ retourId: "r1", ligneOrigineId: "savon", quantite: "1", remiseEnRayon: false }],
        ventes,
        lignes
      );
      expect(r.coutRemis).toBe(0);
      expect(brut(18000, 4000, r).brut).toBe(95);
    });
  });

  it("une marge sans chiffre d'affaires n'est pas zéro", () => {
    expect(brut(0, 0, { caHt: 0, coutRemis: 0, nombre: 0 }).marge).toBeNull();
  });

  describe("la fenêtre des retours", () => {
    const debut = new Date(2026, 10, 1);
    const fin = new Date(2026, 10, 8);
    const retour = (r: Partial<RetourTire> & { id: string }): RetourTire => ({
      status: "completed",
      isDeleted: false,
      approvedAt: new Date(2026, 10, 3),
      returnDate: new Date(2026, 9, 20),
      originalSaleId: "v1",
      ...r,
    });

    it("date un retour par son approbation, pas par sa création", () => {
      const ids = retoursDeLaFenetre(
        [retour({ id: "dans" }), retour({ id: "avant", approvedAt: new Date(2026, 9, 30) })],
        [],
        debut,
        fin
      ).map((r) => r.id);
      expect(ids).toEqual(["dans"]);
    });

    it("sans approbation enregistrée, retombe sur la date du retour", () => {
      const ids = retoursDeLaFenetre(
        [retour({ id: "r", approvedAt: null, returnDate: new Date(2026, 10, 2) })],
        [],
        debut,
        fin
      ).map((r) => r.id);
      expect(ids).toEqual(["r"]);
    });

    it("un brouillon ne compte pas, sauf si son approbation attend dans le journal", () => {
      const brouillon = retour({ id: "b", status: "draft", approvedAt: null });
      expect(retoursDeLaFenetre([brouillon], [], debut, fin)).toEqual([]);
      expect(
        retoursDeLaFenetre(
          [brouillon],
          [{ retourId: "b", occurredAt: new Date(2026, 10, 5) }],
          debut,
          fin
        ).map((r) => r.id)
      ).toEqual(["b"]);
    });

    it("une approbation en file hors de la fenêtre ne compte pas", () => {
      const brouillon = retour({ id: "b", status: "draft", approvedAt: null });
      expect(
        retoursDeLaFenetre(
          [brouillon],
          [{ retourId: "b", occurredAt: new Date(2026, 10, 9) }],
          debut,
          fin
        )
      ).toEqual([]);
    });

    it("une ligne tirée terminée prime : le retour ne compte qu'une fois", () => {
      const retenus = retoursDeLaFenetre(
        [retour({ id: "r" })],
        [{ retourId: "r", occurredAt: new Date(2026, 10, 4) }],
        debut,
        fin
      );
      expect(retenus).toHaveLength(1);
    });

    it("un retour rejeté ou supprimé ne compte jamais", () => {
      expect(
        retoursDeLaFenetre(
          [
            retour({ id: "rej", status: "rejected" }),
            retour({ id: "sup", isDeleted: true }),
          ],
          [
            { retourId: "rej", occurredAt: new Date(2026, 10, 4) },
            { retourId: "sup", occurredAt: new Date(2026, 10, 4) },
          ],
          debut,
          fin
        )
      ).toEqual([]);
    });
  });
});
