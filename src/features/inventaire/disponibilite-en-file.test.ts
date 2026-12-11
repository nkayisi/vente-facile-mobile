import { etatDisponibilite, type GestesPourSaisie } from "./disponibilite-en-file";

const AUCUN: GestesPourSaisie = { acteDAjout: new Map(), retires: [], avecRetrait: new Set() };

function gestes(g: Partial<GestesPourSaisie>): GestesPourSaisie {
  return { ...AUCUN, ...g };
}

describe("ce qu'une saisie doit savoir de la disponibilité", () => {
  it("un article indisponible sans geste en file MANQUE", () => {
    const e = etatDisponibilite(["p1", "p2"], new Set(["p1", "p2"]), AUCUN);
    expect(e).toEqual({ manquants: ["p1", "p2"], dependances: [] });
  });

  it("un ajout en file ne manque plus, mais la saisie DÉPEND de lui", () => {
    const e = etatDisponibilite(
      ["p1", "p2", "p1"],
      new Set(["p1", "p2"]),
      gestes({ acteDAjout: new Map([["p1", "op-1"], ["p2", "op-2"]]) })
    );
    expect(e.manquants).toEqual([]);
    expect(e.dependances.sort()).toEqual(["op-1", "op-2"]);
  });

  it("un article disponible n'ajoute ni manque ni dépendance", () => {
    expect(etatDisponibilite(["p1"], new Set(), AUCUN)).toEqual({
      manquants: [],
      dependances: [],
    });
  });

  it("un RETRAIT en file fait manquer un article disponible dans la table", () => {
    // Le serveur appliquera le retrait avant la saisie : partie, elle serait refusée.
    const e = etatDisponibilite(
      ["p1"],
      new Set(),
      gestes({ retires: ["p1"], avecRetrait: new Set(["p1"]) })
    );
    expect(e).toEqual({ manquants: ["p1"], dependances: [] });
  });

  it("retiré PUIS rendu disponible : la saisie dépend de l'ajout qui le rétablit", () => {
    const e = etatDisponibilite(
      ["p1"],
      new Set(),
      gestes({ acteDAjout: new Map([["p1", "op-9"]]), avecRetrait: new Set(["p1"]) })
    );
    expect(e).toEqual({ manquants: [], dependances: ["op-9"] });
  });

  it("un ajout REDONDANT ne crée pas de dépendance", () => {
    // Déjà disponible dans la table, aucun retrait : dépendre de l'ajout ferait
    // refuser la saisie s'il était refusé, pour un article déjà disponible.
    const e = etatDisponibilite(
      ["p1"],
      new Set(),
      gestes({ acteDAjout: new Map([["p1", "op-3"]]) })
    );
    expect(e).toEqual({ manquants: [], dependances: [] });
  });
});
