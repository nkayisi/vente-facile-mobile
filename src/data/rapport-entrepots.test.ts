/**
 * Le rapport par entrepôt : brut, charges et net, et ce qu'on ne sait pas.
 *
 * Le serveur sert encore `expenses_total` et `result` aux terminaux
 * antérieurs ; ils valent désormais les CHARGES et le NET. Ce terminal lit les
 * champs nommés, et un serveur antérieur, qui ne les rend pas, donne « - ».
 */
const mockGet = jest.fn();
jest.mock("@/api/client", () => ({ api: { get: (...a: unknown[]) => mockGet(...a) } }));
jest.mock("./devise-principale", () => ({ deviseOuPrincipale: (d: string | null) => d ?? "USD" }));

import { chargerRapportEntrepots, ecartHorsEntrepot } from "./rapport-entrepots";

const CTX = { organisation: "org", debut: "2026-11-01", fin: "2026-11-30" };

const ligne = (extra: Record<string, unknown>) => ({
  warehouse_id: "w1",
  warehouse_name: "Boutique",
  warehouse_code: "B",
  sales_total: "1160.00",
  sales_count: 2,
  cash_in: "0",
  cash_out: "0",
  cash_net: "0",
  stock_value: "0",
  ...extra,
});

beforeEach(() => mockGet.mockReset());

describe("le rapport par entrepôt", () => {
  it("lit le brut, les charges et le net", async () => {
    const champs = {
      gross_profit: "1000.00",
      charges_total: "300.00",
      net_profit: "700.00",
      // Les champs d'avant, pour un terminal antérieur : ignorés ici.
      expenses_total: "300.00",
      result: "700.00",
    };
    mockGet.mockResolvedValue({
      currency: "USD",
      warehouses: [ligne(champs)],
      total: { ...ligne(champs), net_profit_unavailable_reason: null },
    });
    const r = await chargerRapportEntrepots(CTX);
    expect(r.lignes[0]).toMatchObject({ brut: 1000, charges: 300, net: 700 });
    expect(r.total).toMatchObject({ brut: 1000, charges: 300, net: 700 });
    expect(r.motifNet).toBeNull();
  });

  it("un net non calculé est INCONNU, pas zéro, et dit son motif", async () => {
    const champs = {
      gross_profit: "1000.00",
      charges_total: null,
      net_profit: null,
      expenses_total: null,
      result: null,
    };
    mockGet.mockResolvedValue({
      warehouses: [ligne(champs)],
      total: {
        ...ligne(champs),
        net_profit_unavailable_reason: "Le bénéfice net ne se calcule pas pour un vendeur.",
      },
    });
    const r = await chargerRapportEntrepots(CTX);
    expect(r.lignes[0]).toMatchObject({ brut: 1000, charges: null, net: null });
    expect(r.motifNet).toBe("Le bénéfice net ne se calcule pas pour un vendeur.");
  });

  it("UN SERVEUR ANTÉRIEUR NE FAIT PAS LIRE « VENTES MOINS DÉPENSES » COMME UN BÉNÉFICE", async () => {
    // Sans `gross_profit`, `result` valait ventes TTC moins toutes les
    // dépenses : le montrer sous « Bénéfice net » reproduirait le défaut.
    mockGet.mockResolvedValue({
      warehouses: [ligne({ expenses_total: "300.00", result: "860.00" })],
      total: ligne({ expenses_total: "300.00", result: "860.00" }),
    });
    const r = await chargerRapportEntrepots(CTX);
    expect(r.lignes[0]).toMatchObject({ brut: null, charges: null, net: null });
  });

  it("met la charge d'établissement que le total déduit dans une ligne « Sans entrepôt »", async () => {
    const ligneW = { gross_profit: "1000.00", charges_total: "34.00", net_profit: "966.00" };
    mockGet.mockResolvedValue({
      warehouses: [ligne(ligneW)],
      total: { ...ligne({ gross_profit: "1000.00", charges_total: "44.00", net_profit: "956.00" }) },
    });
    const r = await chargerRapportEntrepots(CTX);
    // Une LIGNE du tableau, pas une phrase : la colonne retombe sur son total.
    expect(r.sansEntrepot).toMatchObject({
      nom: "Sans entrepôt",
      ventes: 0,
      brut: 0,
      charges: 10,
      net: -10,
    });
  });

  it("pas de ligne « Sans entrepôt » quand tout est réparti", async () => {
    const champs = { gross_profit: "1000.00", charges_total: "34.00", net_profit: "966.00" };
    mockGet.mockResolvedValue({ warehouses: [ligne(champs)], total: ligne(champs) });
    const r = await chargerRapportEntrepots(CTX);
    expect(r.sansEntrepot).toBeNull();
  });

  it("un rapport équilibré n'a AUCUN écart, même quand les flottants en laissent un", () => {
    expect(ecartHorsEntrepot(0.3, [0.1, 0.2])).toBe(0);
  });
});
