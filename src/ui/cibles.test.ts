/**
 * Les cibles tactiles : le plancher Material, aux paliers du texte.
 *
 * Ce que ce test garde ne lève rien quand il casse : une cible qui rétrécit se
 * dessine très bien, et c'est le marchand qui déclenche l'entrée voisine.
 */
import { CIBLE_PLANCHER, TOLERANCE_APPUI, cibles, debordCompact } from "./cibles";
import { PALIERS_TEXTE } from "./typographie";

const FACTEURS = [1, ...PALIERS_TEXTE.map((p) => p.facteur)];

describe("le plancher", () => {
  it("est celui de Material : 48 partout, 56 au comptoir et pour un champ", () => {
    expect(cibles(1)).toMatchObject({ min: 48, pos: 56, champ: 56, compacte: 40 });
  });

  it("ne descend jamais sous le plancher, même pour un facteur inférieur à 1", () => {
    expect(cibles(0.8)).toMatchObject({ min: 48, pos: 56, champ: 56 });
  });

  it("la tolérance de glissement est celle d'Android, et elle est inférieure à la moitié d'une cible", () => {
    // Au-delà de la moitié, glisser d'une rangée sur sa voisine et relâcher
    // déclencherait encore la première : le défaut exact qu'on ferme.
    expect(TOLERANCE_APPUI).toBe(8);
    expect(TOLERANCE_APPUI).toBeLessThan(CIBLE_PLANCHER.min / 2);
  });
});

describe("les paliers", () => {
  it("chaque cible grandit avec le texte, et ne rétrécit jamais d'un palier au suivant", () => {
    let avant = cibles(1);
    for (const f of FACTEURS) {
      const c = cibles(f);
      expect(c.min).toBeGreaterThanOrEqual(avant.min);
      expect(c.pos).toBeGreaterThanOrEqual(avant.pos);
      expect(c.compacte).toBeGreaterThanOrEqual(avant.compacte);
      avant = c;
    }
  });

  it("le terminal de caisse (palier 20/16) touche 60 points, 70 au comptoir", () => {
    expect(cibles(20 / 16)).toMatchObject({ min: 60, pos: 70, champ: 70, compacte: 50 });
  });

  it("rend des points ENTIERS : un bord fractionnaire est flou en densité 1", () => {
    for (const f of FACTEURS) {
      const c = cibles(f);
      for (const v of [c.min, c.pos, c.champ, c.compacte, c.etirement]) {
        expect(Number.isInteger(v)).toBe(true);
      }
    }
  });
});

describe("un contrôle compact", () => {
  it("atteint la cible minimale par son débord vertical, à chaque palier", () => {
    for (const f of FACTEURS) {
      const c = cibles(f);
      expect(c.compacte + 2 * c.etirement).toBeGreaterThanOrEqual(c.min);
    }
  });

  it("ne déborde JAMAIS sur les côtés : deux puces voisines ne partagent rien", () => {
    const d = debordCompact(cibles(1));
    expect(d.left).toBe(0);
    expect(d.right).toBe(0);
    expect(d.top).toBe(d.bottom);
  });
});
