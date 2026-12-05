import { PALIERS_TEXTE, corpsDe } from "@/ui/typographie";

import { HAUTEUR_ONGLETS, corpsDesOnglets, hauteurOnglets, styleBarreOnglets } from "./metriques";
import { cibles } from "@/ui/cibles";

describe("le style de la barre d'onglets", () => {
  it("redonne EXACTEMENT la géométrie d'origine quand le système annonce sa marge", () => {
    // C'est l'invariant qui rend la compensation sûre à livrer sans avoir vu
    // le défaut : sur un appareil sain, rien ne bouge.
    expect(styleBarreOnglets(24)).toEqual({
      height: HAUTEUR_ONGLETS + 24,
      paddingBottom: 24,
    });
    expect(styleBarreOnglets(0)).toEqual({ height: HAUTEUR_ONGLETS, paddingBottom: 0 });
  });

  it("GRANDIT de la marge posée, et la réserve à l'intérieur", () => {
    // Le cas `marge_absente` : la barre doit à la fois monter de 48 points et
    // pousser ses icônes de 48 vers le haut. `height` sans `paddingBottom`
    // laisserait les icônes centrées sur la barre du système.
    expect(styleBarreOnglets(48)).toEqual({
      height: HAUTEUR_ONGLETS + 48,
      paddingBottom: 48,
    });
  });
});

describe("le corps des libellés de la barre d'onglets", () => {
  const PROPRIETAIRE = ["Accueil", "Caisse", "POS", "Stock", "Paramètres"];

  it("un téléphone de 360 points réduit la série juste assez pour « Paramètres »", () => {
    const corps = corpsDesOnglets(PROPRIETAIRE, 1, 360);
    expect(corps.fontSize).toBeLessThan(corpsDe("xs", 1).fontSize);
    expect(corps.fontSize).toBeGreaterThanOrEqual(11);
  });

  it("un téléphone plus large garde la légende de l'échelle", () => {
    expect(corpsDesOnglets(PROPRIETAIRE, 1, 393)).toBe(corpsDe("xs", 1));
    expect(corpsDesOnglets(PROPRIETAIRE, 17 / 16, 448)).toBe(corpsDe("xs", 17 / 16));
  });

  it("une barre de libellés courts ne réduit rien, même étroite", () => {
    expect(corpsDesOnglets(["POS", "Stock"], 1, 320)).toBe(corpsDe("xs", 1));
  });

  it("une barre vide ne lève pas", () => {
    expect(corpsDesOnglets([], 1, 360)).toBe(corpsDe("xs", 1));
  });
});

describe("la hauteur de la barre suit la cible", () => {
  it("un bouton d'onglet (la barre moins son filet) touche toujours la cible du palier", () => {
    for (const { facteur } of PALIERS_TEXTE) {
      expect(hauteurOnglets(facteur) - 1).toBeGreaterThanOrEqual(cibles(facteur).min);
    }
  });

  it("un petit téléphone garde la barre d'origine, le terminal la grandit", () => {
    expect(hauteurOnglets(1)).toBe(HAUTEUR_ONGLETS);
    expect(hauteurOnglets(20 / 16)).toBe(61);
    expect(styleBarreOnglets(24, 20 / 16)).toEqual({ height: 61 + 24, paddingBottom: 24 });
  });
});
