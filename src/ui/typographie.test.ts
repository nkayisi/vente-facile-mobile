/**
 * L'échelle de texte : un plancher qui est la taille standard, et des paliers
 * qui ne font que monter.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UNE ÉCHELLE FAUSSE NE LÈVE RIEN.                                        │
 * │                                                                          │
 * │ Un palier qui descend, un arrondi qui fait passer une légende sous 12,  │
 * │ deux tailles qui se confondent : aucun ne plante, tous se voient         │
 * │ seulement sur l'écran d'un marchand, qui conclut que l'application est   │
 * │ « illisible ». C'est très exactement ce qui est arrivé, par un autre     │
 * │ chemin (les `rem` de NativeWind comptés sur 14).                         │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
import {
  ECHELLE_PLANCHER,
  PALIERS_TEXTE,
  TAILLE_DE_SECOURS,
  TAILLE_MINIMALE,
  chasseDe,
  corpsDe,
  corpsQuiTient,
  facteurTexte,
  largeurEstimee,
  separerTaille,
  type TailleTexte,
} from "./typographie";

const ORDRE: TailleTexte[] = ["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl"];
const FACTEURS = PALIERS_TEXTE.map((p) => p.facteur);

describe("le plancher est la taille standard des applications", () => {
  it("légende 12/16, texte secondaire 14/20, corps 16/24 : Material 3", () => {
    // « body small », « body medium », « body large » de Material 3 ; la
    // légende est aussi le « caption 1 » d'Apple.
    expect(ECHELLE_PLANCHER.xs).toEqual({ fontSize: 12, lineHeight: 16 });
    expect(ECHELLE_PLANCHER.sm).toEqual({ fontSize: 14, lineHeight: 20 });
    expect(ECHELLE_PLANCHER.base).toEqual({ fontSize: 16, lineHeight: 24 });
  });

  it("aucun texte sous 12 points, et 11 seulement pour sauver un montant", () => {
    expect(TAILLE_MINIMALE).toBe(12);
    expect(TAILLE_DE_SECOURS).toBe(11);
  });

  it("un téléphone ordinaire a le plancher tel quel", () => {
    for (const largeur of [320, 360, 384, 393, 399]) {
      expect(facteurTexte(largeur)).toBe(1);
    }
  });
});

describe("les paliers suivent la plus petite largeur de l'écran", () => {
  it.each([
    [360, 16],
    [412, 17],
    [448, 17],
    [600, 18],
    [800, 18],
    [839, 18],
    [840, 20],
    [1080, 20],
  ])("plus petite largeur %i : corps de %i points", (largeur, corps) => {
    expect(corpsDe("base", facteurTexte(largeur)).fontSize).toBe(corps);
  });

  it("le facteur ne descend JAMAIS sous 1, ni quand l'écran grandit", () => {
    let precedent = 0;
    for (let largeur = 0; largeur <= 3000; largeur += 7) {
      const f = facteurTexte(largeur);
      expect(f).toBeGreaterThanOrEqual(1);
      expect(f).toBeGreaterThanOrEqual(precedent);
      precedent = f;
    }
  });

  it("les paliers sont rangés, et le premier part de zéro", () => {
    expect(PALIERS_TEXTE[0].cote).toBe(0);
    for (let i = 1; i < PALIERS_TEXTE.length; i += 1) {
      expect(PALIERS_TEXTE[i].cote).toBeGreaterThan(PALIERS_TEXTE[i - 1].cote);
      expect(PALIERS_TEXTE[i].facteur).toBeGreaterThan(PALIERS_TEXTE[i - 1].facteur);
    }
  });
});

describe("à chaque palier, l'échelle reste une échelle", () => {
  it.each(FACTEURS)("facteur %f : aucune taille sous le plancher ni sous 12", (f) => {
    for (const t of ORDRE) {
      const c = corpsDe(t, f);
      expect(c.fontSize).toBeGreaterThanOrEqual(ECHELLE_PLANCHER[t].fontSize);
      expect(c.fontSize).toBeGreaterThanOrEqual(TAILLE_MINIMALE);
    }
  });

  it.each(FACTEURS)("facteur %f : deux tailles voisines ne se confondent pas", (f) => {
    // Un arrondi qui rendrait `xs` égal à `sm` effacerait la hiérarchie entre
    // une légende et le texte qu'elle accompagne.
    for (let i = 1; i < ORDRE.length; i += 1) {
      expect(corpsDe(ORDRE[i], f).fontSize).toBeGreaterThan(corpsDe(ORDRE[i - 1], f).fontSize);
    }
  });

  it.each(FACTEURS)("facteur %f : des points entiers, et un interligne qui respire", (f) => {
    // Un corps fractionnaire se dessine flou sur un écran de densité 1 : celle
    // du terminal de caisse.
    for (const t of ORDRE) {
      const c = corpsDe(t, f);
      expect(Number.isInteger(c.fontSize)).toBe(true);
      expect(Number.isInteger(c.lineHeight)).toBe(true);
      // Le texte qu'on LIT (légendes, texte secondaire, corps) garde au moins
      // un quart d'interligne ; un titre peut être plus serré, comme partout.
      const plancher = t === "xs" || t === "sm" || t === "base" ? 1.25 : 1.09;
      expect(c.lineHeight / c.fontSize).toBeGreaterThanOrEqual(plancher);
    }
  });

  it("le même corps est rendu pour les mêmes entrées", () => {
    expect(corpsDe("sm", 1.125)).toBe(corpsDe("sm", 1.125));
  });
});

describe("la chasse estimée distingue les lettres larges des étroites", () => {
  it("deux mots de dix lettres n'ont pas la même largeur", () => {
    // C'est tout ce qu'un compte de caractères ne voyait pas : la barre du bas
    // d'un téléphone de 360 points coupait « Paramètres » quand « Inventaire »
    // y tenait.
    expect(chasseDe("Paramètres")).toBeGreaterThan(chasseDe("Inventaire"));
  });

  it.each([
    ["Accueil", 42.7],
    ["Caisse", 38.7],
    ["Stock", 32.7],
    ["POS", 24.7],
  ])("« %s » en légende de 12 : jamais plus étroit que mesuré (%f), à 6 %% près", (mot, mesure) => {
    // Relevés sur l'émulateur, libellés de la barre d'onglets en Inter medium.
    // Une estimation plus ÉTROITE que le texte réel laisserait passer une
    // ellipse ; trop large, elle réduirait un libellé qui tient.
    const estime = largeurEstimee(mot, "xs", 1);
    expect(estime).toBeGreaterThanOrEqual(mesure);
    expect(estime).toBeLessThanOrEqual(mesure * 1.06);
  });

  it("les lettres larges comptent plus que les autres", () => {
    expect(chasseDe("m")).toBeGreaterThan(chasseDe("n"));
    expect(chasseDe("W")).toBeGreaterThan(chasseDe("N"));
    expect(chasseDe("i")).toBeLessThan(chasseDe("n"));
  });

  it("un accent ne change pas la chasse de sa lettre", () => {
    expect(chasseDe("é")).toBe(chasseDe("e"));
    expect(chasseDe("É")).toBe(chasseDe("E"));
  });

  it("les chiffres ont tous la même chasse : les montants s'alignent", () => {
    const chasses = new Set("0123456789".split("").map(chasseDe));
    expect(chasses.size).toBe(1);
  });

  it("l'espace insécable d'un montant compte comme une espace étroite", () => {
    expect(chasseDe("1\u202F000")).toBeLessThan(chasseDe("10000"));
  });

  it("la largeur suit le corps : le terminal compte plus large que le téléphone", () => {
    expect(largeurEstimee("Stock", "xs", 1.25)).toBeGreaterThan(largeurEstimee("Stock", "xs", 1));
  });
});

describe("un texte trop long rétrécit jusqu'à 11 points, jamais tronqué", () => {
  // Le rail du terminal (100 points, légende de 15), moins ses deux marges.
  const RAIL = 92;

  it("un texte qui tient garde le corps de l'échelle, au même objet près", () => {
    expect(corpsQuiTient("Stock", "xs", 1.25, RAIL)).toBe(corpsDe("xs", 1.25));
  });

  it("un texte qui ne tient pas cède juste assez pour tenir", () => {
    const long = "Abonnements";
    const corps = corpsQuiTient(long, "xs", 1.25, RAIL);
    expect(corps.fontSize).toBeLessThan(corpsDe("xs", 1.25).fontSize);
    expect(corps.fontSize).toBeGreaterThanOrEqual(TAILLE_DE_SECOURS);
    // La largeur estimée au corps retenu tient dans le rail.
    const parPoint = largeurEstimee(long, "xs", 1.25) / corpsDe("xs", 1.25).fontSize;
    expect(parPoint * corps.fontSize).toBeLessThanOrEqual(RAIL);
  });

  it("une série prend le corps de son texte le plus large", () => {
    const serie = ["POS", "Stock", "Abonnements"];
    expect(corpsQuiTient(serie, "xs", 1.25, RAIL)).toEqual(
      corpsQuiTient("Abonnements", "xs", 1.25, RAIL)
    );
  });

  it("l'interligne ne bouge pas : la rangée garde sa hauteur", () => {
    expect(corpsQuiTient("x".repeat(40), "xs", 1.25, RAIL).lineHeight).toBe(
      corpsDe("xs", 1.25).lineHeight
    );
  });

  it("jamais sous 11 points, même pour un texte démesuré", () => {
    expect(corpsQuiTient("x".repeat(200), "2xl", 1, 60).fontSize).toBe(TAILLE_DE_SECOURS);
  });

  it("une largeur inconnue n'impose rien", () => {
    expect(corpsQuiTient("x".repeat(200), "sm", 1, 0)).toBe(corpsDe("sm", 1));
  });
});

describe("la classe de taille sort de la liste de classes", () => {
  it("est retirée, et rendue à part", () => {
    expect(separerTaille("text-sm font-sans text-muted-foreground")).toEqual({
      reste: "font-sans text-muted-foreground",
      taille: "sm",
    });
  });

  it("ne confond pas une couleur ni un alignement avec une taille", () => {
    expect(separerTaille("text-center text-destructive text-2xl")).toEqual({
      reste: "text-center text-destructive",
      taille: "2xl",
    });
  });

  it("sans classe de taille, rien n'est imposé", () => {
    expect(separerTaille("font-sans-bold text-primary").taille).toBeNull();
  });

  it("s'il en reste deux, la dernière écrite gagne", () => {
    expect(separerTaille("text-xs text-lg").taille).toBe("lg");
  });
});
