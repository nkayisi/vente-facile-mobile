import { gestesDeLArticle, gestesDeLEntrepot, lignesDisponibilite } from "./disponibilite-article";

const t = (min: number) => new Date(Date.UTC(2026, 11, 9, 10, min));

describe("le dernier geste en file l'emporte, entrepôt par entrepôt", () => {
  it("un retrait après un ajout retire", () => {
    const g = gestesDeLArticle(
      "p1",
      [{ id: "a", payload: { product: "p1", warehouses: ["w1", "w2"] }, occurredAt: t(1), envoi: "en_attente" }],
      [{ id: "r", payload: { product: "p1", warehouse: "w1" }, occurredAt: t(2), envoi: "en_attente" }]
    );
    expect(g.get("w1")?.sens).toBe("retrait");
    expect(g.get("w2")?.sens).toBe("ajout");
  });

  it("un ajout après un retrait rend disponible", () => {
    const g = gestesDeLArticle(
      "p1",
      [{ id: "a", payload: { product: "p1", warehouses: ["w1"] }, occurredAt: t(3), envoi: "bloque" }],
      [{ id: "r", payload: { product: "p1", warehouse: "w1" }, occurredAt: t(2), envoi: "en_attente" }]
    );
    expect(g.get("w1")).toEqual({ sens: "ajout", envoi: "bloque" });
  });

  it("les gestes d'un autre article ne comptent pas", () => {
    const g = gestesDeLArticle(
      "p1",
      [{ id: "a", payload: { product: "p2", warehouses: ["w1"] }, occurredAt: t(1), envoi: "en_attente" }],
      []
    );
    expect(g.size).toBe(0);
  });
});

describe("les lignes de la section Disponibilité", () => {
  const entrepots = [
    { id: "w1", nom: "Boutique" },
    { id: "w2", nom: "Réserve" },
    { id: "w3", nom: "Ancien dépôt", actif: false },
  ];

  it("la table tirée dit ce qui est disponible", () => {
    const l = lignesDisponibilite({
      entrepots,
      disponibles: new Set(["w1"]),
      stocks: new Map(),
      gestes: new Map(),
      gerables: new Set(["w1", "w2"]),
    });
    expect(l.map((x) => [x.id, x.disponible, x.gerable])).toEqual([
      ["w1", true, true],
      ["w2", false, true],
      ["w3", false, false],
    ]);
    expect(l[2].actif).toBe(false);
  });

  it("un geste en file prime sur la table tirée", () => {
    const l = lignesDisponibilite({
      entrepots,
      disponibles: new Set(["w1"]),
      stocks: new Map(),
      gestes: new Map([
        ["w1", { sens: "retrait" as const, envoi: "en_attente" as const }],
        ["w2", { sens: "ajout" as const, envoi: "en_attente" as const }],
      ]),
      gerables: new Set(),
    });
    expect(l[0]).toMatchObject({ disponible: false, enFile: "retrait" });
    expect(l[1]).toMatchObject({ disponible: true, enFile: "ajout" });
  });

  it("le retrait est fermé tant qu'il reste du stock ou du réservé", () => {
    const l = lignesDisponibilite({
      entrepots,
      disponibles: new Set(["w1", "w2"]),
      stocks: new Map([
        ["w1", { quantite: 3, reserve: 0 }],
        ["w2", { quantite: 0, reserve: 1 }],
      ]),
      gestes: new Map(),
      gerables: new Set(["w1", "w2"]),
    });
    expect(l[0].motifRetrait).toBe("Stock restant");
    expect(l[1].motifRetrait).toBe("Stock réservé");
  });

  it("un stock à zéro ne ferme rien, et un indisponible n'a pas de motif", () => {
    const l = lignesDisponibilite({
      entrepots,
      disponibles: new Set(["w1"]),
      stocks: new Map([
        ["w1", { quantite: 0, reserve: 0 }],
        ["w2", { quantite: 5, reserve: 0 }],
      ]),
      gestes: new Map(),
      gerables: new Set(["w1", "w2"]),
    });
    expect(l[0].motifRetrait).toBeNull();
    expect(l[1].motifRetrait).toBeNull();
  });
});

describe("les gestes en file sur un entrepôt", () => {
  it("le dernier geste de chaque article l'emporte, les autres entrepôts ne comptent pas", () => {
    expect(
      gestesDeLEntrepot(
        "w1",
        [
          { id: "a1", payload: { product: "p1", warehouses: ["w1"] }, occurredAt: t(1), envoi: "en_attente" },
          { id: "a2", payload: { product: "p2", warehouses: ["w2"] }, occurredAt: t(1), envoi: "en_attente" },
          { id: "a3", payload: { product: "p3", warehouses: ["w1"] }, occurredAt: t(5), envoi: "en_attente" },
        ],
        [
          { id: "r1", payload: { product: "p1", warehouse: "w1" }, occurredAt: t(2), envoi: "en_attente" },
          { id: "r3", payload: { product: "p3", warehouse: "w1" }, occurredAt: t(4), envoi: "en_attente" },
        ]
      )
    ).toMatchObject({ ajoutes: ["p3"], retires: ["p1"] });
  });

  it("retient l'acte d'AJOUT dont une saisie dépendra, et tout article portant un retrait", () => {
    const g = gestesDeLEntrepot(
      "w1",
      [
        { id: "a1", payload: { product: "p1", warehouses: ["w1"] }, occurredAt: t(3), envoi: "en_attente" },
        { id: "a2", payload: { product: "p2", warehouses: ["w1"] }, occurredAt: t(1), envoi: "en_attente" },
      ],
      [
        // p1 : retiré PUIS rendu disponible ; p2 : rendu disponible PUIS retiré.
        { id: "r1", payload: { product: "p1", warehouse: "w1" }, occurredAt: t(2), envoi: "en_attente" },
        { id: "r2", payload: { product: "p2", warehouse: "w1" }, occurredAt: t(4), envoi: "bloque" },
      ]
    );
    expect(g.ajoutes).toEqual(["p1"]);
    expect(g.retires).toEqual(["p2"]);
    expect([...g.acteDAjout]).toEqual([["p1", "a1"]]);
    // Le comptoir compte TOUT retrait, quel qu'en soit l'ordre.
    expect([...g.avecRetrait].sort()).toEqual(["p1", "p2"]);
  });
});
