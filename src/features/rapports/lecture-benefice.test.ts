/**
 * Les MÊMES cas que `frontend/lib/reports/benefice.test.ts` : le terminal et le
 * back-office disent la même chose du même bénéfice.
 */
import { etatDuNet, margeBrute, type MargesLues } from "./lecture-benefice";

const base: MargesLues = {
  gross_margin_percentage: "77.78",
  total_expenses: "30.00",
  net_profit: "75.00",
  net_margin_percentage: "55.56",
  returns_count: 0,
  lines_without_cost: 0,
};

describe("le bénéfice à l'écran du terminal", () => {
  it("rend le net et ses charges quand il est calculé", () => {
    expect(etatDuNet(base)).toEqual({ calcule: true, net: 75, marge: 55.56, charges: 30 });
  });

  it("dit pourquoi le net n'est pas calculé, et ne l'invente jamais à zéro", () => {
    const pm = {
      ...base,
      total_expenses: null,
      net_profit: null,
      net_margin_percentage: null,
      net_profit_unavailable_reason: "Le bénéfice net ne se calcule pas pour un vendeur.",
    };
    expect(etatDuNet(pm)).toEqual({
      calcule: false,
      motif: "Le bénéfice net ne se calcule pas pour un vendeur.",
    });
  });

  it("un motif l'emporte toujours sur un nombre", () => {
    const pm = { ...base, net_profit_unavailable_reason: "Vous ne voyez que vos propres ventes." };
    expect(etatDuNet(pm).calcule).toBe(false);
  });

  it("un serveur antérieur, sans motif, rend un net zéro comme un nombre", () => {
    // Le champ manque, le net vaut « 0.00 » : c'est un nombre, pas un motif.
    expect(etatDuNet({ net_profit: "0.00" })).toEqual({
      calcule: true,
      net: 0,
      marge: null,
      charges: 0,
    });
  });

  it("une marge sans chiffre d'affaires n'est pas zéro", () => {
    expect(margeBrute({ ...base, gross_margin_percentage: null })).toBeNull();
  });
});
