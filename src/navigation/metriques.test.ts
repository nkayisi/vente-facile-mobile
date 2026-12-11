import fs from "node:fs";
import path from "node:path";

import { PALIERS_TEXTE, corpsDe } from "@/ui/typographie";

import {
  HAUTEUR_ONGLETS,
  ICONE_INDICATEUR,
  ICONE_NAVIGATION,
  corpsDesOnglets,
  hauteurOnglets,
  styleBarreOnglets,
} from "./metriques";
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

describe("une seule taille d'icône pour toute la navigation", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ LA BARRE D'ONGLETS ÉCRIVAIT 22, LE MENU LATÉRAL 18, LE RAIL 20.         │
   * │                                                                          │
   * │ Trois surfaces pour les MÊMES onze sections, trois tailles de glyphe,    │
   * │ et rien pour le signaler : un marchand qui replie sa barre latérale      │
   * │ voyait ses icônes changer de taille. Elles lisent désormais une seule    │
   * │ constante, et ce balayage refuse qu'une quatrième valeur réapparaisse.   │
   * └──────────────────────────────────────────────────────────────────────────┘
   *
   * ⚠ IL BALAIE AUSSI `(tabs)/_layout.tsx`, qui vit sous `src/app/` : c'est la
   * troisième surface de la même navigation, et la seule dont la taille était
   * juste. La laisser dehors, c'est laisser dériver celle qui sert de référence.
   *
   * ⚠ ET LUI SEUL DE CE DOSSIER, surtout pas ses voisins. Les ÉCRANS d'onglet
   * y vivent aussi, et l'icône d'un bouton ou d'une ligne de liste a toute
   * raison d'avoir sa propre taille : la première écriture de ce balayage en a
   * nommé une trentaine, toutes légitimes. Un garde-fou qui crie sur du code
   * sain finit désactivé, et on perd le contrôle avec lui.
   */
  const CE_FICHIER = path.basename(__filename).replace(".test.ts", ".ts");
  /** `size={20}`, `size={Math.round(22 * facteur)}` : un nombre écrit à la main. */
  const LITTERALE = /\bsize=\{(?:[^{}]*\b)?\d+\b/;

  function sources(): { chemin: string; texte: string }[] {
    const trouves: { chemin: string; texte: string }[] = [];
    for (const nom of fs.readdirSync(__dirname)) {
      if (!nom.endsWith(".tsx") && !nom.endsWith(".ts")) continue;
      if (nom.endsWith(".test.ts") || nom.endsWith(".test.tsx") || nom === CE_FICHIER) continue;
      const chemin = path.join(__dirname, nom);
      trouves.push({ chemin, texte: fs.readFileSync(chemin, "utf8") });
    }
    const onglets = path.join(__dirname, "..", "app", "(app)", "(tabs)", "_layout.tsx");
    trouves.push({ chemin: onglets, texte: fs.readFileSync(onglets, "utf8") });
    return trouves;
  }

  it("le balayage MORD : il lit bien les fichiers de navigation", () => {
    const lus = sources();
    expect(lus.length).toBeGreaterThan(8);
    expect(lus.some((f) => f.chemin.endsWith("menu-lateral.tsx"))).toBe(true);
    expect(lus.some((f) => f.chemin.endsWith("_layout.tsx"))).toBe(true);
  });

  it("aucune taille d'icône écrite à la main", () => {
    const fautifs: string[] = [];
    for (const { chemin, texte } of sources()) {
      texte.split("\n").forEach((ligne, i) => {
        if (LITTERALE.test(ligne)) fautifs.push(`${path.basename(chemin)}:${i + 1} ${ligne.trim()}`);
      });
    }
    expect(fautifs).toEqual([]);
  });

  it("l'indicateur de l'entrée active reste subordonné au glyphe de tête", () => {
    expect(ICONE_INDICATEUR).toBeLessThan(ICONE_NAVIGATION);
  });

  it("le glyphe remplit sa rangée comme Material, à chaque palier", () => {
    // Material : 24 dans une rangée de 56, soit 0,43. Le menu flottait à 0,37.
    for (const { facteur } of PALIERS_TEXTE) {
      const glyphe = Math.round(ICONE_NAVIGATION * facteur);
      const rangee = cibles(facteur).min;
      expect(glyphe / rangee).toBeGreaterThanOrEqual(0.42);
      expect(glyphe / rangee).toBeLessThanOrEqual(0.5);
    }
  });
});
