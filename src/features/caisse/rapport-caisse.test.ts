/**
 * Les MÊMES cas que `frontend/lib/cashbook/rapport-caisse.test.ts` : les deux
 * modules sont des miroirs, et changer une règle d'un seul côté doit faire
 * tomber l'un des deux jeux.
 */
import {
  accentDeLigne,
  cellulesDeLaPeriode,
  cellulesDuMouvement,
  devisesDuRapport,
  lignesDesSoldes,
  estTriDuBilan,
  estVueBilan,
  porteeAvecBilan,
  texteDuMontant,
  texteDuNombre,
  titreDeVue,
  tonDuMontant,
  TRIS_BILAN,
  VUES_BILAN,
} from "./rapport-caisse";

describe("le bilan", () => {
  it("propose Actif, Passif, Synthèse, dans cet ordre", () => {
    expect(VUES_BILAN.map((v) => v.label)).toEqual(["Actif", "Passif", "Synthèse"]);
    expect(estVueBilan("synthese")).toBe(true);
    expect(estVueBilan("mouvements")).toBe(false);
    expect(titreDeVue("passif")).toBe("Passif de caisse");
  });

  it("propose les cinq tris du serveur, alphabétique en tête", () => {
    expect(TRIS_BILAN.map((t) => t.valeur)).toEqual([
      "alpha",
      "montant_desc",
      "montant_asc",
      "comptoir",
      "nombre",
    ]);
    expect(estTriDuBilan("nombre")).toBe(true);
    expect(estTriDuBilan("au_hasard")).toBe(false);
  });

  it("ne se propose pas sur la journée", () => {
    expect(porteeAvecBilan("daily")).toBe(false);
    expect(porteeAvecBilan("monthly")).toBe(true);
    expect(porteeAvecBilan("annual")).toBe(true);
    expect(porteeAvecBilan("custom")).toBe(true);
  });
});

describe("la présentation", () => {
  it("met en relief les totaux, pas les lignes", () => {
    expect(accentDeLigne("line")).toBeUndefined();
    expect(accentDeLigne("total")).toBe("total");
    expect(accentDeLigne("grand_total")).toBe("grand_total");
  });

  it("met une sous-ligne en retrait : elle ne s'ajoute pas à sa ligne", () => {
    expect(accentDeLigne("detail")).toBe("detail");
  });

  it("colore les lignes de l'actif et du passif, jamais un solde ni un zéro", () => {
    expect(tonDuMontant("actif", "line", "120.00")).toBe("success");
    expect(tonDuMontant("passif", "line", "120.00")).toBe("destructive");
    expect(tonDuMontant("synthese", "line", "120.00")).toBeNull();
    expect(tonDuMontant("actif", "total", "120.00")).toBeNull();
    expect(tonDuMontant("actif", "line", "0.00")).toBeNull();
    expect(tonDuMontant("actif", "line", null)).toBeNull();
  });

  it("laisse une cellule vide quand rien ne la concerne, jamais un zéro", () => {
    const formater = (m: string, d: string) => `${m} ${d}`;
    expect(texteDuMontant(null, "USD", formater)).toBe("");
    expect(texteDuMontant("", "USD", formater)).toBe("");
    expect(texteDuMontant("0.00", "USD", formater)).toBe("0.00 USD");
    expect(texteDuNombre(null)).toBe("");
    expect(texteDuNombre(0)).toBe("0");
  });
});

describe("les tableaux des rapports : une colonne par devise", () => {
  it("ne remplit que les colonnes de la devise d'un mouvement", () => {
    expect(
      cellulesDuMouvement({ currency: "USD", direction: "in", amount: "20.00", running_balance: "120.00" })
    ).toEqual({ USD: { in: "20.00", out: null, balance: "120.00" } });
    expect(
      cellulesDuMouvement({ currency: "CDF", direction: "out", amount: "500", running_balance: "1000" })
    ).toEqual({ CDF: { in: null, out: "500", balance: "1000" } });
  });

  it("lit le solde calculé par le serveur, le solde stocké n'étant qu'un repli", () => {
    const m = { currency: "USD", direction: "in", amount: "5", balance_after: "999" };
    expect(cellulesDuMouvement({ ...m, running_balance: "105" }).USD.balance).toBe("105");
    expect(cellulesDuMouvement(m).USD.balance).toBe("999");
  });

  it("laisse vides les entrées et sorties d'une devise immobile, pas son solde", () => {
    const cellules = cellulesDeLaPeriode({
      key: "2026-10-03",
      label: "03/10/2026",
      by_currency: {
        CDF: { total_in: "500.00", total_out: "0.00", balance: "500.00" },
        USD: { total_in: "0.00", total_out: "0.00", balance: "40.00" },
      },
    });
    expect(cellules.CDF).toEqual({ in: "500.00", out: null, balance: "500.00" });
    expect(cellules.USD).toEqual({ in: null, out: null, balance: "40.00" });
  });

  it("prend les devises du serveur, sinon celles des soldes, jamais aucune", () => {
    expect(devisesDuRapport({ currencies: ["USD", "CDF"] }, "CDF")).toEqual(["USD", "CDF"]);
    expect(devisesDuRapport({ by_currency: [{ currency: "CDF" }] }, "USD")).toEqual(["CDF"]);
    expect(devisesDuRapport({}, "CDF")).toEqual(["CDF"]);
  });

  it("pose les soldes en relevés, une colonne par devise, sans rien recalculer", () => {
    const lignes = lignesDesSoldes([
      { currency: "CDF", opening_balance: "100", total_in: "50", total_out: "20", net: "30", closing_balance: "130" },
      { currency: "USD", opening_balance: "1", total_in: "0", total_out: "0", net: "0", closing_balance: "1" },
    ]);
    expect(lignes.map((l) => l.libelle)).toEqual([
      "Ouverture",
      "Entrées",
      "Sorties",
      "Solde de la période",
      "Clôture",
    ]);
    expect(lignes[4].montants).toEqual({ CDF: "130", USD: "1" });
    expect(lignes[4].style).toBe("grand_total");
  });
});
