/**
 * Garde-fous de doctrine.
 *
 * Ce ne sont pas des tests de rendu mais des invariants de FICHIERS. Ils sont
 * là parce que chacune de ces règles a déjà été enfreinte, et parce qu'aucune
 * ne se voit à l'exécution : un écran resté blanc en thème sombre ne se
 * découvre qu'à la nuit tombée, et une `Alert.alert` a l'air normale jusqu'à
 * ce qu'on la voie sur les deux plateformes.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import ts from "typescript";
import { join, relative, resolve } from "node:path";

import { LIBELLES_VERROU_PERIMETRE } from "@vente-facile/core";

import { tablesTirees } from "@/db/tables";
import { PALETTES } from "./tokens";

const RACINE = resolve(__dirname, "..");

function fichiers(dir: string, ext = [".ts", ".tsx"]): string[] {
  const sortie: string[] = [];
  for (const nom of readdirSync(dir)) {
    const chemin = join(dir, nom);
    if (statSync(chemin).isDirectory()) sortie.push(...fichiers(chemin, ext));
    else if (ext.some((e) => nom.endsWith(e)) && !nom.endsWith(".test.ts") && !nom.endsWith(".test.tsx")) {
      sortie.push(chemin);
    }
  }
  return sortie;
}

/**
 * Les ÉCRANS : les routes de `src/app/`, et les corps de fiche qu'elles rendent
 * (`src/features/<module>/fiche-<nom>.tsx`).
 *
 * ⚠ Une fiche a quitté sa route pour servir aussi le volet de droite d'une
 * liste (`ui/liste-fiche.tsx`). Un balayage qui ne lirait que `src/app/` ne la
 * verrait plus : la règle qu'il porte cesserait de valoir pour quinze écrans,
 * et il resterait vert.
 */
function fichiersEcrans(): string[] {
  const fiches = fichiers(join(RACINE, "features")).filter((f) => /[\\/]fiche-[^\\/]+\.tsx$/.test(f));
  return [...fichiers(join(RACINE, "app")), ...fiches];
}

/** Le code, commentaires retirés : une règle citée dans un commentaire n'est pas une infraction. */
function sansCommentaires(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/**
 * Comme `sansCommentaires`, mais les POSITIONS sont préservées.
 *
 * Retirer les commentaires décale tous les index : un garde-fou qui compte ses
 * lignes dans la source amputée NOMME une ligne qui ne correspond à rien dans
 * le fichier réel, et envoie chercher au mauvais endroit. Mesuré : le défaut de
 * `types-caisse.ts` était rapporté ligne 64 pour une ligne 138.
 *
 * On blanchit donc chaque caractère de commentaire, en gardant les sauts de
 * ligne : le code lu est le même, et `relative(…):ligne` devient cliquable.
 */
function commentairesBlanchis(source: string): string {
  const blanchir = (bloc: string) => bloc.replace(/[^\n]/g, " ");
  return source
    .replace(/\/\*[\s\S]*?\*\//g, blanchir)
    .replace(/^\s*\/\/.*$/gm, blanchir);
}

describe("aucune couleur en dur", () => {
  /**
   * Le viseur de la caméra est NOIR par nature : un scanner de code-barres qui
   * suivrait le thème clair serait illisible. Le papier d'un ticket est BLANC.
   * Les deux exceptions tiennent au matériel, pas à un oubli.
   */
  const EXCEPTIONS = [
    "app/(app)/pos/scan.tsx",
    // L'aperçu du logo des tickets montre ce qui sortira sur le PAPIER, qui est
    // blanc par nature : un logo noir sur fond transparent disparaîtrait sur le
    // fond sombre du thème, et le marchand croirait son logo vide.
    "features/parametres/champ-logo.tsx",
  ];

  const interdits =
    /\b(?:bg|text|border)-(?:white|black|gray-\d+|orange-\d+|red-\d+|green-\d+|blue-\d+)\b/;

  it("aucun écran n'écrit une couleur Tailwind littérale", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const rel = relative(RACINE, f);
      if (EXCEPTIONS.some((e) => rel.endsWith(e))) continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      const m = code.match(interdits);
      if (m) fautifs.push(`${rel} : ${m[0]}`);
    }
    // Les composants lisent `bg-card`, `text-muted-foreground` : c'est le
    // fournisseur de thème qui décide ce que ces noms valent. Une couleur
    // littérale resterait claire en thème sombre, en silence.
    expect(fautifs).toEqual([]);
  });

  it("aucune variante `dark:` : un seul endroit décide du thème", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      if (/\bdark:[a-z-]+/.test(sansCommentaires(readFileSync(f, "utf8")))) {
        fautifs.push(relative(RACINE, f));
      }
    }
    expect(fautifs).toEqual([]);
  });
});

describe("aucune graisse de police", () => {
  it("les écrans posent une FAMILLE, jamais un `font-weight`", () => {
    // Sur Android, une famille custom ne synthétise pas les graisses :
    // `font-semibold` sur Inter rend du regular, sans erreur ni avertissement.
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      const m = code.match(/\bfont-(?:thin|light|normal|medium|semibold|bold|extrabold|black)\b/);
      if (m) fautifs.push(`${relative(RACINE, f)} : ${m[0]}`);
    }
    expect(fautifs).toEqual([]);
  });
});

describe("aucun composant natif de dialogue", () => {
  it("`Alert` de react-native n'est importé nulle part", () => {
    // Il ignore le thème sombre, ignore la police, ne sait pas rendre un
    // montant en chiffres tabulaires, et son bouton destructif n'est rouge que
    // sur iOS. `AlertDialog` le remplace.
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (/import \{[^}]*\bAlert\b[^}]*\} from "react-native"/.test(code)) {
        fautifs.push(relative(RACINE, f));
      }
    }
    expect(fautifs).toEqual([]);
  });
});

describe("aucune classe utilitaire inerte", () => {
  /**
   * Une classe que NativeWind ne sait pas traduire ne lève rien : elle est
   * simplement ignorée, et le défaut ne se voit qu'à l'œil, sur un écran qu'on
   * ne regarde pas de près.
   *
   * `tabular-nums` est le cas rencontré, et il n'est pas cosmétique : sans
   * chasse fixe, une colonne de montants ondule et devient pénible à balayer,
   * ce qui est exactement l'usage d'un écran de créances. La chasse fixe passe
   * par la prop `numeric` de `Text`, qui pose `fontVariant`.
   */
  const INERTES = [
    { classe: "tabular-nums", remplacer: "la prop `numeric` de `Text`" },
    { classe: "slashed-zero", remplacer: "la prop `numeric` de `Text`" },
    { classe: "antialiased", remplacer: "rien : le lissage n'est pas réglable ici" },
  ];

  /**
   * On ne regarde QUE le contenu des `className`. `tabular-nums` est aussi une
   * valeur légitime de `fontVariant` en React Native - c'est même la manière
   * correcte de l'obtenir, et `ui/text.tsx` l'emploie. Chercher la chaîne dans
   * tout le fichier condamnerait le remède avec le mal.
   */
  function classes(source: string): string[] {
    const sortie: string[] = [];
    for (const m of source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
      sortie.push(m[1] ?? m[2] ?? "");
    }
    return sortie;
  }

  it("aucun fichier n'écrit une classe que NativeWind ignore", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const listes = classes(sansCommentaires(readFileSync(f, "utf8")));
      for (const { classe, remplacer } of INERTES) {
        const motif = new RegExp(`\\b${classe}\\b`);
        if (listes.some((l) => motif.test(l))) {
          fautifs.push(`${relative(RACINE, f)} : ${classe} - employer ${remplacer}`);
        }
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou VOIT une classe inerte dans un `className`", () => {
    // Sans cette vérification, resserrer l'analyse aux `className` pourrait la
    // rendre aveugle sans que rien ne le signale.
    expect(classes('<Text className="shrink-0 tabular-nums" />')).toEqual([
      "shrink-0 tabular-nums",
    ]);
    expect(classes('style={{ fontVariant: ["tabular-nums"] }}')).toEqual([]);
  });
});

describe("aucune taille de texte écrite à la main", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ UNE TAILLE ÉCRITE À LA MAIN ÉCHAPPE À L'ÉCHELLE.                        │
   * │                                                                          │
   * │ `text-[10px]`, `leading-3`, `fontSize: 11` : aucune ne grandit sur une   │
   * │ tablette, et chacune peut passer sous 12 points. C'était le cas du       │
   * │ bandeau de stock des cartes du comptoir (10), de la pastille du bouton   │
   * │ Filtres (11) et des libellés de la barre d'onglets (11). Pire, `Text`    │
   * │ ne reconnaît que les classes de l'échelle : une `text-[11px]` passée en  │
   * │ `className` serait RECOUVERTE par le corps de la variante, en silence.   │
   * └──────────────────────────────────────────────────────────────────────────┘
   *
   * Une taille passe par la variante de `Text`, par une classe de l'échelle
   * (`text-xs` … `text-4xl`), ou par `corpsDe` pour un texte que `Text` ne
   * dessine pas (la saisie d'un champ, la barre d'onglets).
   */
  const ARBITRAIRE = /\btext-\[\d/;
  const INTERLIGNE = /\bleading-[\w[\]]/;
  const LITTERALE = /\bfontSize\s*:\s*\d/;

  it("aucun fichier n'écrit une taille, un interligne ou un corps littéral", () => {
    const fautifs: string[] = [];
    let vus = 0;
    for (const f of fichiers(RACINE)) {
      // L'échelle elle-même est la seule à écrire des corps : c'est son objet.
      if (f.includes(".test.") || relative(RACINE, f) === join("ui", "typographie.ts")) continue;
      vus += 1;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      for (const [motif, nom] of [
        [ARBITRAIRE, "taille arbitraire"],
        [INTERLIGNE, "interligne écrit à la main"],
        [LITTERALE, "corps littéral"],
      ] as const) {
        if (motif.test(code)) fautifs.push(`${relative(RACINE, f)} : ${nom}`);
      }
    }
    expect(vus).toBeGreaterThan(200);
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou VOIT les trois formes, et laisse passer l'échelle", () => {
    expect(ARBITRAIRE.test('className="text-center text-[10px]"')).toBe(true);
    expect(INTERLIGNE.test('className="text-xs leading-4"')).toBe(true);
    expect(LITTERALE.test("style={{ fontSize: 11 }}")).toBe(true);
    expect(ARBITRAIRE.test('className="text-xs text-[#fff]"')).toBe(false);
    expect(LITTERALE.test("style={{ fontSize: legende.fontSize }}")).toBe(false);
    expect(INTERLIGNE.test('className="text-xs font-sans"')).toBe(false);
  });

  it("seuls `Text` et l'écran d'erreur dessinent un texte de React Native", () => {
    // Tout autre texte passerait à côté de l'échelle. L'écran d'erreur est
    // monté hors des fournisseurs : il lit le plancher à la source.
    const permis = [join("ui", "text.tsx"), join("ui", "ecran-erreur.tsx")];
    const IMPORT_TEXT = /import\s*\{[^}]*\bText\b[^}]*\}\s*from\s*"react-native"/;
    const lecteurs = fichiers(RACINE)
      .filter((f) => !f.includes(".test."))
      .filter((f) => IMPORT_TEXT.test(sansCommentaires(readFileSync(f, "utf8"))))
      .map((f) => relative(RACINE, f))
      .sort();
    expect(lecteurs).toEqual([...permis].sort());
  });
});

describe("aucun formatage par `Intl`", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ UNE LOCALE INCONNUE NE LÈVE PAS, ELLE SE REPLIE SUR L'ANGLAIS.          │
   * │                                                                          │
   * │ C'est la raison d'être d'`intl-fr.ts` dans `@vente-facile/core`, et      │
   * │ cette règle n'était tenue que dans le noyau : sept écrans appelaient     │
   * │ encore `toLocaleDateString("fr-CD")`. « lundi 31 août » sortirait        │
   * │ « Monday, August 31 » sur un terminal dont le moteur n'embarque pas la   │
   * │ donnée de locale - et JAMAIS sur l'émulateur qui a servi à écrire        │
   * │ l'écran, ni sur la machine du développeur. Le défaut ne se découvrirait  │
   * │ donc qu'en production, sur un parc qu'on ne voit pas.                    │
   * │                                                                          │
   * │ Le noyau rend « 31 août 2026 », « 31 août, 14:07 » et « 14:07 » ;        │
   * │ `data/dates.ts` porte les deux formes numériques qui lui manquent.       │
   * └──────────────────────────────────────────────────────────────────────────┘
   */
  it("aucun fichier n'appelle `toLocale*String` ni `Intl`", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      const m = code.match(/\btoLocale[A-Za-z]*String\s*\(|\bIntl\./);
      if (m) fautifs.push(`${relative(RACINE, f)} : ${m[0]}`);
    }
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou VOIT un appel, et laisse passer un commentaire", () => {
    const motif = /\btoLocale[A-Za-z]*String\s*\(|\bIntl\./;
    expect(motif.test('d.toLocaleDateString("fr-CD")')).toBe(true);
    expect(motif.test("new Intl.NumberFormat()")).toBe(true);
    expect(motif.test(sansCommentaires("// voir toLocaleDateString"))).toBe(false);
    expect(motif.test("formatDateFr(d)")).toBe(false);
  });
});

describe("aucune quantité sous l'unité perdue en route", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ « 0,5 » SE LISAIT « 1 », ET « 0,3 » SE LISAIT « 0 ».                     │
   * │                                                                          │
   * │ Les quantités se vendent au POIDS : tout champ de quantité du serveur    │
   * │ est un `DecimalField(max_digits=15, decimal_places=3)`, et le plus petit │
   * │ pas enregistrable est 0,001. Deux formes d'écriture trahissaient cette   │
   * │ règle sans qu'aucun outil ne le voie :                                   │
   * │                                                                          │
   * │  1. `formatNumber(q)` et `formatNumberFr(q, 0)`. Ce sont des formateurs  │
   * │     d'ENTIERS, et leur contrat est juste : `(0.5).toFixed(0)` rend « 1 » │
   * │     et 0,3 rend « 0 ». Quatorze sites leur passaient une quantité, dont  │
   * │     la fiche d'une réquisition, qui affichait « 1 kg » pour une demande  │
   * │     d'un demi. Le magasinier relisait un bordereau qui ne disait plus ce │
   * │     qu'il avait demandé.                                                 │
   * │  2. un nombre interpolé BRUT à côté de son unité. « 0.5 » au point       │
   * │     anglais, et « 0.3000000000000007 » sur une part vrac dérivée d'un    │
   * │     total quantisé - sur le TICKET IMPRIMÉ, entre autres.                │
   * │                                                                          │
   * │ Le remède est un helper unique du noyau, `formatUnitQuantity`, plus      │
   * │ `receipt.formatQuantityWithUnit` pour le papier, qui n'a pas le même     │
   * │ séparateur de milliers.                                                  │
   * └──────────────────────────────────────────────────────────────────────────┘
   *
   * ⚠ LE REMÈDE DE LA PREMIÈRE RÈGLE EST GRATUIT, et c'est ce qui la rend
   * tenable. `formatQuantity(12)` et `formatNumber(12)` rendent tous deux
   * « 12 » : les deux ne diffèrent QUE sur une valeur fractionnaire. Un faux
   * positif se corrige donc en changeant un nom de fonction, sans changer un
   * pixel. Un garde-fou qui crie sur du code sain finit désactivé.
   *
   * ⚠ LA SECONDE RAISONNE PAR ADJACENCE, jamais sur le nom de la valeur : elle
   * constate qu'un nombre est collé à une unité accordée, ce qu'aucun comptage
   * d'objets ne fait. Un `pluralizeUnit(mot, 2)` posé SEUL dans un libellé de
   * champ est légitime, et n'est pas signalé.
   *
   * Portée, et elle est assumée : l'adjacence ne voit pas les enveloppes du
   * type `const mot = (n: number) => pluralizeUnit(l.unite ?? "unité", n)`, où
   * rien ne relie textuellement le mot au nombre. C'est le même aveu que la
   * règle de la devise typée formule juste en dessous.
   *
   * Le back-office a SON balayage, `pnpm check:quantites` : le mobile tourne
   * sur jest, le web sur des scripts, et aucun des deux ne lance l'autre.
   */
  const NOM_QUANTITE =
    "quantit|qty|loose|vrac|scelle|contenant|compte|demande|restant|stock|unites|total";

  /**
   * Les COMPTES D'OBJETS, nommés un par un.
   *
   * ⚠ LA DISTINCTION NE SE LIT PAS DANS LE NOM, et le motif reste donc large :
   * `stockAlors` est le stock figé d'une réquisition, donc décimal, quand
   * `stockBas` est un NOMBRE DE PRODUITS sous leur seuil. Les deux portent le
   * mot « stock ». Resserrer le motif pour écarter le second faisait
   * disparaître le premier, qui est un vrai défaut.
   *
   * On exempte donc par liste, et cette liste est courte parce qu'un compte
   * d'objets ne peut pas être fractionnaire : si elle s'allonge, c'est que
   * quelqu'un y range une quantité.
   */
  const COMPTE_D_OBJETS = /\b(?:stockBas|nbProduits|nombre[A-Z]|count)\b/;

  const FORMATEUR_ENTIER = new RegExp(
    `\\bformatNumber\\s*\\(\\s*[^;]{0,80}?(?:${NOM_QUANTITE})` +
      `|\\bformatNumberFr\\s*\\(\\s*[^,;]{0,60}?(?:${NOM_QUANTITE})[^,;]{0,20},\\s*0\\s*\\)`,
    "i"
  );

  it("aucun formateur d'ENTIERS ne reçoit une quantité", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = commentairesBlanchis(readFileSync(f, "utf8"));
      code.split("\n").forEach((ligne, i) => {
        if (FORMATEUR_ENTIER.test(ligne) && !COMPTE_D_OBJETS.test(ligne)) {
          fautifs.push(`${relative(RACINE, f)}:${i + 1} ${ligne.trim().slice(0, 90)}`);
        }
      });
    }
    expect(fautifs).toEqual([]);
  });

  /**
   * Les sites où un nombre est collé à une unité accordée, sans formateur.
   *
   * ⚠ LE BALAYAGE ET SON TEST DE MORSURE PARTAGENT CETTE FONCTION, et ce n'est
   * pas de l'élégance : un test de morsure qui ne reproduit pas la forme de
   * production valide une forme qui n'existe nulle part. Ma première écriture
   * ne reprenait que l'adjacence, sans l'exemption, et déclarait fautif un
   * `${formatQuantity(x)} ${pluralizeUnit(...)}` parfaitement sain.
   */
  function brutColleAUneUnite(code: string): { index: number; extrait: string }[] {
    // Les deux écritures : interpolation de gabarit, et JSX.
    const ADJACENT = /(?:\$\{([^{}]+)\}\s*\$\{\s*pluralizeUnit|\{([^{}]+)\}\s*\{\s*pluralizeUnit)/g;
    const DEJA_FORMATE = /format(?:Quantity|UnitQuantity|Decimal|NumberFr|Packaged|Number)/;
    const sortie: { index: number; extrait: string }[] = [];
    let m: RegExpExecArray | null;
    while ((m = ADJACENT.exec(code)) !== null) {
      const capture = m[1] ?? m[2] ?? "";
      if (DEJA_FORMATE.test(capture)) continue;
      sortie.push({ index: m.index, extrait: m[0].trim().slice(0, 80) });
    }
    return sortie;
  }

  it("aucun nombre brut collé à une unité accordée", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = commentairesBlanchis(readFileSync(f, "utf8"));
      for (const { index, extrait } of brutColleAUneUnite(code)) {
        const ligne = code.slice(0, index).split("\n").length;
        fautifs.push(`${relative(RACINE, f)}:${ligne} ${extrait}`);
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("les deux garde-fous VOIENT, et laissent passer le légitime", () => {
    const mord = (s: string) => brutColleAUneUnite(s).length > 0;

    // Ce qu'ils doivent attraper.
    expect(FORMATEUR_ENTIER.test("formatNumber(r?.unitesVendues ?? 0)")).toBe(true);
    expect(FORMATEUR_ENTIER.test("formatNumberFr(l.demande, 0)")).toBe(true);
    expect(mord("`${detail} ${pluralizeUnit(mot, detail)}`")).toBe(true);
    expect(mord("{total} {pluralizeUnit(mot, total)}")).toBe(true);

    // Ce qu'ils doivent laisser passer.
    expect(FORMATEUR_ENTIER.test("formatNumber(nbClients)")).toBe(false);
    expect(COMPTE_D_OBJETS.test("formatNumber(inventaire?.stockBas ?? 0)")).toBe(true);
    expect(COMPTE_D_OBJETS.test("formatNumberFr(l.stockAlors, 0)")).toBe(false);
    expect(FORMATEUR_ENTIER.test("formatNumberFr(l.demande, 3)")).toBe(false);
    expect(mord("`${formatQuantity(detail)} ${pluralizeUnit(mot, detail)}`")).toBe(false);
    expect(mord("`${formatUnitQuantity(q, mot)}`")).toBe(false);
    expect(mord('`Quantité en ${pluralizeUnit(retailWord, 2)}`')).toBe(false);
    // Et le commentaire qui cite la règle n'est pas une infraction.
    expect(FORMATEUR_ENTIER.test(commentairesBlanchis("// voir formatNumber(quantite)"))).toBe(false);
  });
});

describe("aucun montant sans devise", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ `money(x, "")` REND UN MONTANT SANS SYMBOLE, EN SILENCE.                 │
   * │                                                                          │
   * │ `symbolOf` du noyau ne se replie sur la devise par défaut que si le code │
   * │ lui EST ÉGAL ; une chaîne vide ne l'est pas, donc le symbole vaut la     │
   * │ chaîne vide, et « 190 240,5 $ » sort « 190 240,5 » - suivi d'une espace, │
   * │ le gabarit interpolant toujours le séparateur. Dans une application      │
   * │ MULTI-DEVISE, le même chiffre vaut soit trois dollars, soit trois        │
   * │ francs, et le nombre nu a l'air parfaitement correct.                    │
   * │                                                                          │
   * │ Ce n'est même pas qu'un défaut d'affichage : `observabilite/rature.ts`   │
   * │ ANCRE les montants sur leur devise pour les raturer avant Sentry. Un     │
   * │ montant sans symbole n'est donc pas raturé et part EN CLAIR.             │
   * └──────────────────────────────────────────────────────────────────────────┘
   *
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ LA PREMIÈRE VERSION NE VOYAIT QUE LE LITTÉRAL, ET C'EST LA FORME LA      │
   * │ PLUS RARE.                                                               │
   * │                                                                          │
   * │ Elle cherchait `money(…, "")`, ce qui exige une virgule immédiatement    │
   * │ avant les guillemets. Elle manquait donc :                               │
   * │                                                                          │
   * │  - `money.money(f.solde, f.devise ?? "")` - le repli écrit DANS l'appel, │
   * │    trouvé sur deux écrans (contacts, fiche fournisseur) ;                │
   * │  - la classe TYPÉE, de loin la plus large : vingt lectures de `data/`    │
   * │    posaient `devise: l.currency ?? ""`, et l'écran écrivait plus loin un │
   * │    innocent `money.money(v.total, v.devise)`. Rien ne relie              │
   * │    textuellement les deux, et aucune expression régulière ne le pourra.  │
   * │                                                                          │
   * │ On interdit donc la FABRICATION plutôt que l'usage : une devise vide ne  │
   * │ doit naître nulle part. `deviseOuPrincipale` de `data/devise-principale` │
   * │ est le point de passage unique, et le serveur applique la même règle à   │
   * │ l'écriture (`CurrencyService.resolve` dans chaque `save()`).             │
   * └──────────────────────────────────────────────────────────────────────────┘
   */

  /** Une devise vide passée à un formateur de montant. */
  const APPEL_VIDE = /\b(?:money|amountOnly|formatMoney)\s*\([^;]*?,\s*(?:""|''|``)\s*\)/;

  /**
   * Une devise vide FABRIQUÉE : `x ?? ""`, `x || ""`, `devise: ""`, sur un
   * identifiant qui parle de devise. C'est la forme qui a réellement produit
   * le défaut, et celle que la première version manquait entièrement.
   */
  //: L'identifiant doit être un CODE de devise, pas n'importe quel champ qui
  //: commence par « currency » : `currency_symbol ?? ""` est légitime dans un
  //: titre, où l'absence de symbole laisse simplement lire « USD ». D'où la
  //: frontière de mot, que le souligné de `currency_symbol` ne satisfait pas.
  const CODE_DEVISE = String.raw`(?:\bdevise(?:[A-Z]\w*)?|\bcurrency(?:Code)?)\b`;
  const FABRIQUE = new RegExp(
    `${CODE_DEVISE}\\s*(?:\\?\\?|\\|\\|)\\s*(?:""|''|\`\`)` +
      `|${CODE_DEVISE}\\s*:\\s*(?:""|''|\`\`)`
  );

  //: Le module qui PORTE le repli, et le seul qui ait le droit d'écrire la
  //: forme interdite - dans sa propre implémentation comme dans sa docstring.
  const EXCEPTIONS = ["data/devise-principale.ts"];

  it("aucun appel ne passe une devise vide", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      const m = code.match(APPEL_VIDE);
      if (m) fautifs.push(`${relative(RACINE, f)} : ${m[0].slice(0, 60)}`);
    }
    expect(fautifs).toEqual([]);
  });

  it("aucune lecture ne FABRIQUE une devise vide", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const rel = relative(RACINE, f);
      if (EXCEPTIONS.some((e) => rel.endsWith(e))) continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      const m = code.match(FABRIQUE);
      if (m) fautifs.push(`${rel} : ${m[0].slice(0, 60)}`);
    }
    // Le repli est la devise PRINCIPALE, jamais la chaîne vide : les lignes
    // d'avant le multi-devise n'ont pas perdu leur devise, l'établissement
    // n'en avait qu'une. Employer `deviseOuPrincipale`, ou `money.primaryCode`.
    expect(fautifs).toEqual([]);
  });

  it("les deux garde-fous VOIENT ce qu'ils interdisent", () => {
    // Sans cette vérification, une expression trop étroite passerait pour un
    // dépôt propre - ce qui est exactement arrivé à la version précédente.
    expect(APPEL_VIDE.test('money.money(total, "")')).toBe(true);
    expect(APPEL_VIDE.test("money(l.total, '')")).toBe(true);
    expect(APPEL_VIDE.test("money.amountOnly(reste, '')")).toBe(true);
    expect(APPEL_VIDE.test("money.money(total, money.primaryCode)")).toBe(false);

    // Les trois formes de fabrication réellement trouvées dans le dépôt.
    expect(FABRIQUE.test('money.money(f.solde, f.devise ?? "")')).toBe(true);
    expect(FABRIQUE.test('devise: l.currency ?? "",')).toBe(true);
    expect(FABRIQUE.test('const code = l.devise || "";')).toBe(true);
    expect(FABRIQUE.test('devise: "",')).toBe(true);

    // Et ce qu'il ne doit PAS attraper : un repli honnête, ou un tout autre champ.
    expect(FABRIQUE.test("devise: deviseOuPrincipale(l.currency),")).toBe(false);
    expect(FABRIQUE.test('devise: s.currency ?? ctx.devisePrincipale,')).toBe(false);
    expect(FABRIQUE.test('email: s.email?.trim() || "",')).toBe(false);
    // Le SYMBOLE d'une devise n'est pas son code : absent, il laisse lire
    // « USD » dans un titre, ce qui est juste.
    expect(FABRIQUE.test('`${d.currency_symbol ?? ""} ${d.currency_code ?? \'\'}`')).toBe(false);
  });
});

describe("un seul propriétaire par bord de zone sûre", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ DEUX COMPOSANTS QUI AJOUTENT LE MÊME INSET DOUBLENT LA MARGE.           │
   * │                                                                          │
   * │ La règle est écrite dans `AppBar` : « `AppBar` ne pose AUCUNE zone sûre, │
   * │ c'est `Screen` qui s'en charge », parce que deux composants qui ajoutent │
   * │ `insets.top` donnent une barre de quatre-vingt-dix points. Elle vaut     │
   * │ pour le bas de la même façon, et `Fab` l'avait enfreinte.                │
   * └──────────────────────────────────────────────────────────────────────────┘
   *
   * ⚠ LA RÈGLE COUVRE DÉSORMAIS TOUT `src/`, ET ELLE N'A AUCUNE EXCEPTION.
   *
   * Elle ne balayait que `src/ui/`, si bien que quatre fichiers de
   * `navigation/`, `features/` et `app/` lisaient les insets sans que rien ne
   * le voie - et un cinquième serait apparu sans bruit. Surtout : tant que la
   * lecture est éparpillée, le PLANCHER de `marge-basse.ts` devrait s'écrire à
   * chaque endroit, donc il serait oublié quelque part, et l'endroit oublié
   * serait un bouton sous la barre du système.
   *
   * L'exception naturelle - l'écran de relevé, qui doit montrer ce que le
   * système ANNONCE - n'en est pas une : `useMargesSysteme` expose `brut` et
   * `fenetre` précisément pour qu'il passe par la même porte. Une règle sans
   * exception se tient ; une règle à cinq exceptions se négocie.
   */
  const SOURCE_UNIQUE = join("ui", "zone-sure.ts");
  const LECTURE_BRUTE = /\buse(SafeAreaInsets|SafeAreaFrame)\b/;

  it("le balayage MORD, et il balaie bien tout le dossier", () => {
    // Un balayage qui ne balaie rien passe au vert et ne prouve rien : ce
    // dépôt l'a déjà payé trois fois.
    expect(fichiers(RACINE).length).toBeGreaterThan(200);
    expect(
      LECTURE_BRUTE.test(readFileSync(join(RACINE, SOURCE_UNIQUE), "utf8"))
    ).toBe(true);
  });

  it("un seul fichier de `src/` lit les marges du système", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const nom = relative(RACINE, f);
      if (nom === SOURCE_UNIQUE) continue;
      // ⚠ On vise les HOOKS, jamais le paquet : `app/_layout.tsx` monte
      // `SafeAreaProvider`, qui est le fournisseur et non un propriétaire de
      // bord. Le condamner serait crier sur du code légitime.
      if (LECTURE_BRUTE.test(sansCommentaires(readFileSync(f, "utf8")))) {
        fautifs.push(nom);
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("aucune barre du bas n'est écrite à la main, sauf une, nommée", () => {
    /**
     * ┌──────────────────────────────────────────────────────────────────────────┐
     * │ C'EST LE GARDE-FOU QUI AURAIT ATTRAPÉ L'ÉCRAN DE SCAN.                  │
     * │                                                                          │
     * │ Il était le seul écran dont le rendu principal vivait hors de `Screen` : │
     * │ sa barre du bas réservait quarante points EN DUR, assez par accident     │
     * │ face à une poignée gestuelle, huit points de trop peu face à une barre à │
     * │ trois boutons. Rien ne le signalait - l'écran s'affiche dans les deux    │
     * │ cas.                                                                     │
     * └──────────────────────────────────────────────────────────────────────────┘
     *
     * ⚠ EXIGER QUE LE FICHIER CONTIENNE UN `<Screen` NE SUFFIT PAS, ET C'EST
     * MESURÉ : `pos/scan.tsx` en contenait DEUX - ses branches de chargement et
     * de permission - pendant que son rendu principal n'en avait aucun. Écrite
     * ainsi, la règle passait au vert sur le défaut même qu'elle devait
     * attraper. On interdit donc le MOTIF, avec des exceptions NOMMÉES.
     */
    const BARRE = /absolute[^"'`]*\bbottom-0\b|\bbottom-0\b[^"'`]*absolute/;

    /**
     * `(tabs)/vendre.tsx` : la barre y est géométriquement sûre - écran
     * d'onglet, donc la scène est déjà dimensionnée au-dessus de la barre
     * d'onglets - et elle ne porte AUCUN champ de saisie, donc rien ne se
     * retrouve sous le clavier. C'est ce qui la distingue du panier, converti.
     */
    const NOMMEES = [join("app", "(app)", "(tabs)", "vendre.tsx")];

    // Le balayage MORD : la barre que ce lot vient de retirer du scanner.
    expect(BARRE.test("absolute inset-x-0 bottom-0 bg-black/70 px-4 pb-10 pt-4")).toBe(true);
    expect(BARRE.test("absolute inset-x-0 top-0 flex-row items-center")).toBe(false);

    const fautifs: string[] = [];
    for (const f of fichiersEcrans()) {
      const nom = relative(RACINE, f);
      if (NOMMEES.includes(nom)) continue;
      if (BARRE.test(sansCommentaires(readFileSync(f, "utf8")))) fautifs.push(nom);
    }
    expect(fautifs).toEqual([]);

    // Et les exceptions existent encore : une liste qui ne désigne plus rien
    // se périme en silence, et on croirait la règle plus stricte qu'elle n'est.
    for (const nom of NOMMEES) {
      expect(BARRE.test(readFileSync(join(RACINE, nom), "utf8"))).toBe(true);
    }
  });

  it("toute modale prend sa zone sûre, et déclare sa translucidité", () => {
    /**
     * ┌──────────────────────────────────────────────────────────────────────────┐
     * │ UNE MODALE EST RENDUE HORS DE L'ARBRE DE `Screen`.                      │
     * │                                                                          │
     * │ Personne ne pose sa zone sûre à sa place : elle doit la prendre par la   │
     * │ main unique. Le sélecteur de quantité du comptoir ne le faisait pas -    │
     * │ vingt-quatre points en dur, soit une poignée gestuelle, et son bouton    │
     * │ « Ajouter » passait sous une barre à trois boutons.                      │
     * └──────────────────────────────────────────────────────────────────────────┘
     *
     * ⚠ LES DEUX PROPS DE TRANSLUCIDITÉ SONT INERTES AUJOURD'HUI, et on les
     * exige quand même : `ReactModalHostView.kt` force leurs getters à `true`
     * tant que le bord-à-bord est actif, or il l'est par un drapeau Gradle posé
     * dans un dossier GITIGNORÉ que ce dépôt ne contrôle pas. Écrites, la
     * géométrie des modales n'en dépend plus. `Modal.js` impose de poser les
     * deux ensemble ou aucune.
     */
    const fautifs: string[] = [];
    let vues = 0;
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!/<Modal\b/.test(code)) continue;
      vues += 1;
      const nom = relative(RACINE, f);
      if (!/\bstatusBarTranslucent\b/.test(code)) fautifs.push(`${nom} : statusBarTranslucent`);
      if (!/\bnavigationBarTranslucent\b/.test(code)) fautifs.push(`${nom} : navigationBarTranslucent`);
      // ⚠ L'APPEL, ET NON LE NOM : un import qui subsiste après le retrait du
      // hook laisserait le balayage au vert. Mesuré en retirant la ligne.
      if (!/useMargesSysteme\s*\(/.test(code)) fautifs.push(`${nom} : zone sûre`);
    }
    // Un balayage qui ne balaie rien passe au vert et ne prouve rien.
    expect(vues).toBeGreaterThanOrEqual(3);
    expect(fautifs).toEqual([]);
  });

  it("la barre d'onglets passe par `styleBarreOnglets`", () => {
    /**
     * ⚠ C'EST LE SEUL BORD QU'UN COMPOSANT ÉTRANGER POSE À NOTRE PLACE.
     *
     * `BottomTabBar` lit l'inset lui-même, et on ne peut pas l'en empêcher :
     * on ne peut que lui repasser la marge corrigée par `tabBarStyle`. Une
     * hauteur écrite à la main dans ce style compterait l'inset une seconde
     * fois sur tout appareil sain, et personne ne le verrait en relisant.
     */
    const code = sansCommentaires(
      readFileSync(join(RACINE, "app", "(app)", "(tabs)", "_layout.tsx"), "utf8")
    );
    expect(code).toContain("tabBarStyle");
    expect(code).toMatch(/styleBarreOnglets\(/);
    expect(code).not.toMatch(/tabBarStyle:[\s\S]{0,200}?height:/);
  });

  it("l'interrupteur de simulation ne sort pas du diagnostic", () => {
    /**
     * ⚠ SON GARDE-FOU COMPTE PLUS QUE LUI.
     *
     * Il fabrique des mesures fausses. Inerte hors `__DEV__`, il ne peut rien
     * casser en production - mais un écran qui l'appellerait en développement
     * ferait conclure à un défaut là où il n'y en a pas, ou l'inverse. Deux
     * appelants, tous deux nommés : la main qui lit les marges, et l'écran qui
     * les montre.
     */
    const AUTORISES = [join("ui", "zone-sure.ts"), join("app", "(app)", "appareil", "affichage.tsx")];
    const fautifs: string[] = [];
    let vus = 0;
    for (const f of fichiers(RACINE)) {
      const nom = relative(RACINE, f);
      if (!/diagnostic\/simulation/.test(sansCommentaires(readFileSync(f, "utf8")))) continue;
      vus += 1;
      if (!AUTORISES.includes(nom)) fautifs.push(nom);
    }
    expect(vus).toBe(AUTORISES.length);
    expect(fautifs).toEqual([]);
  });

  it("`Screen` DÉLÈGUE son rembourrage, il ne le recalcule pas", () => {
    /**
     * ⚠ CE TEST DE TEXTE EST LA MOITIÉ QUI MANQUE AU TEST PUR.
     *
     * `rembourrageZoneSure` est éprouvé ailleurs, sur l'objet. Mais il
     * resterait vert sur un `Screen` qui ne l'appellerait plus : un écran sans
     * sa marge basse s'affiche parfaitement, avec son dernier bouton sous la
     * barre du système.
     *
     * Il vise un NOM DE SYMBOLE et non une mise en page : il survit à toute
     * réécriture qui garde la délégation, et tombe sur celle qui la perd. Les
     * deux regex qu'il remplace figeaient la graphie exacte de `screen.tsx`,
     * et cassaient sur une réécriture pourtant légitime.
     */
    const code = sansCommentaires(
      readFileSync(join(RACINE, "ui", "screen.tsx"), "utf8")
    );
    expect(code).toMatch(/rembourrageZoneSure\(/);
    expect(code).toMatch(/edges = BORDS_PAR_DEFAUT/);
    expect(code).not.toMatch(/padding(Top|Bottom|Left|Right)\s*:/);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UN CADRAN ET UNE RANGÉE N'ONT PAS LA MÊME ÉCHELLE.                      │
 * │                                                                          │
 * │ `StatValue` part de `text-2xl` en gras, parce que dans une cellule de    │
 * │ `StatStrip` le nombre EST le contenu. Repris dans une rangée, il écrit   │
 * │ « 84 $ » à vingt-quatre points à côté d'une référence à quatorze : le    │
 * │ montant crie, l'identité disparaît, et une liste de vingt ventes devient │
 * │ une colonne de chiffres qu'on ne peut plus relier à rien.                │
 * │                                                                          │
 * │ Relevé à l'écran sur SIX écrans-listes à la fois. Rien ne le signalait : │
 * │ le composant est légitime, il n'était simplement pas chez lui. D'où      │
 * │ `Mesure`, qui porte la même doctrine à l'échelle d'une rangée.           │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UNE PREMIÈRE VERSION DE CE GARDE-FOU EST PASSÉE AU VERT SUR LE DÉFAUT.  │
 * │                                                                          │
 * │ Elle cherchait `valeur={<StatValue`. Or la valeur d'une rangée est       │
 * │ souvent une TERNAIRE - « montant inconnu » d'un côté, le montant de      │
 * │ l'autre - et le composant s'y trouve trois lignes plus bas. Le balayage  │
 * │ ne voyait rien et déclarait l'écran conforme, sur celui-là même dont le  │
 * │ défaut venait d'être mesuré.                                             │
 * │                                                                          │
 * │ On compte donc les ACCOLADES pour délimiter la valeur du prop, et le     │
 * │ test qui suit vérifie que le balayage MORD sur les deux formes. C'est le │
 * │ même piège que le garde-fou des écritures en masse, où `\bqueryset\b`    │
 * │ ne mordait pas sur `self.get_queryset()`.                                │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("l'échelle du cadran ne descend pas dans les rangées", () => {
  /**
   * Le contenu de chaque prop `valeur={...}` d'une rangée, accolades
   * équilibrées. Une ternaire, un fragment ou un appel y sont donc inclus.
   */
  function valeursDeRangee(code: string): string[] {
    const sortie: string[] = [];
    const marque = /\bvaleur=\{/g;
    let m: RegExpExecArray | null;
    while ((m = marque.exec(code)) !== null) {
      let profondeur = 1;
      let i = m.index + m[0].length;
      const debut = i;
      while (i < code.length && profondeur > 0) {
        if (code[i] === "{") profondeur += 1;
        else if (code[i] === "}") profondeur -= 1;
        i += 1;
      }
      sortie.push(code.slice(debut, i - 1));
    }
    return sortie;
  }

  /**
   * `MultiCurrencyTotal` mène au MÊME défaut par un autre chemin : il rend un
   * `StatValue` par défaut. Un balayage qui ne cherche que le nom du composant
   * le manque, et c'est ce qui est arrivé - il restait un solde client à
   * l'échelle du cadran dans la liste des contacts.
   */
  const aLEchelleDuCadran = (valeur: string): boolean =>
    valeur.includes("StatValue") ||
    (valeur.includes("MultiCurrencyTotal") && !valeur.includes('taille="mesure"'));

  it("le balayage MORD, sur la forme directe COMME sur la ternaire", () => {
    const directe = "<DataRow valeur={<StatValue value={x} />} />";
    const ternaire = [
      "<DataRow",
      "  valeur={",
      "    inconnu ? (",
      "      <Text>Montant inconnu</Text>",
      "    ) : (",
      "      <StatValue value={money.money(v.total, v.devise)} />",
      "    )",
      "  }",
      "/>",
    ].join("\n");
    expect(valeursDeRangee(directe).some(aLEchelleDuCadran)).toBe(true);
    // C'est CETTE forme que la première version manquait.
    expect(valeursDeRangee(ternaire).some(aLEchelleDuCadran)).toBe(true);
    expect(
      valeursDeRangee("<DataRow valeur={<Mesure value={x} />} />").some(aLEchelleDuCadran)
    ).toBe(false);
    // Et le second chemin, par le total multi-devises.
    expect(
      valeursDeRangee("<DataRow valeur={<MultiCurrencyTotal lignes={l} />} />").some(
        aLEchelleDuCadran
      )
    ).toBe(true);
    expect(
      valeursDeRangee('<DataRow valeur={<MultiCurrencyTotal lignes={l} taille="mesure" />} />').some(
        aLEchelleDuCadran
      )
    ).toBe(false);
    // Un `StatValue` hors d'une rangée reste légitime : c'est sa place.
    expect(valeursDeRangee("<CarteReleve><StatValue value={r.valeur} /></CarteReleve>")).toEqual([]);
  });

  it("aucune rangée ne rend un montant à l'échelle du cadran", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (valeursDeRangee(code).some(aLEchelleDuCadran)) {
        fautifs.push(relative(RACINE, f));
      }
    }
    // La mesure d'une rangée passe par `Mesure`, ou par un `Text` explicite.
    expect(fautifs).toEqual([]);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UN RELEVÉ VIDE VAUT ZÉRO, ET ZÉRO EST UN MONTANT.                       │
 * │                                                                          │
 * │ Les cadrans écrivaient des PHRASES à la place du chiffre : « Aucune     │
 * │ vente », « Tout est réglé », « Rien en retard ». Un cadran se lit d'un   │
 * │ coup d'oeil, en balayant une colonne de montants ; une phrase casse ce   │
 * │ balayage, et deux cellules voisines ne se comparent plus. Elle occupe en │
 * │ outre la largeur d'un long montant, ce qui fait tomber la valeur d'un    │
 * │ palier de `statValueSize` dès qu'il y en a un.                          │
 * │                                                                          │
 * │ `MultiCurrencyTotal` rend donc « 0 $ » ou « 0 FC » par défaut, dans la   │
 * │ devise de l'établissement. Sept écrans l'écrivaient déjà à la main et    │
 * │ quatre non : c'est cette divergence que le défaut supprime.              │
 * │                                                                          │
 * │ `vide` reste permis pour le seul cas où l'absence ne veut PAS dire zéro  │
 * │ - le sous-total d'une journée dont toutes les ventes ont un montant      │
 * │ inconnu, où « 0 $ » affirmerait une recette nulle qu'on ignore.          │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("aucune phrase à la place d'un montant", () => {
  /** `vide="Aucune vente"` : un littéral qui contient des lettres. */
  const PHRASE = /\bvide=("|')[^"']*\p{L}[^"']*\1/u;

  it("aucun relevé n'écrit une phrase au lieu de zéro", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      const m = code.match(PHRASE);
      if (m) fautifs.push(`${relative(RACINE, f)} : ${m[0].slice(0, 50)}`);
    }
    // `MultiCurrencyTotal` rend le zéro dans la devise de l'établissement :
    // retirer le prop suffit. Voir sa docstring pour la seule exception.
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou VOIT une phrase, et laisse passer le cas légitime", () => {
    expect(PHRASE.test('vide="Aucune vente"')).toBe(true);
    expect(PHRASE.test("vide='Tout est réglé'")).toBe(true);
    // Le sous-total d'une journée sans montant connu : rien ne s'écrit, et
    // surtout pas un zéro qui affirmerait une recette nulle.
    expect(PHRASE.test('vide=""')).toBe(false);
    // Un état vide de LISTE n'est pas un relevé : il a le droit de parler.
    expect(PHRASE.test("vide={{ icon: 'Receipt', titre: 'Aucune vente' }}")).toBe(false);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UNE DATE SE CHOISIT, ELLE NE SE TAPE PAS.                               │
 * │                                                                          │
 * │ Dix caractères dont deux tirets, sur un clavier où le tiret n'est pas    │
 * │ sous le doigt, pour une valeur que l'appareil connaît déjà. Et une faute │
 * │ de frappe ne se voit pas : « 2026-09-32 » a la bonne FORME, le contrôle  │
 * │ d'expression régulière la laisse passer, et c'est le serveur qui refuse  │
 * │ - après le voyage, avec un message de champ que l'écran doit retraduire. │
 * │                                                                          │
 * │ `ChampDate` ouvre le sélecteur du système, qui ne peut PAS produire de   │
 * │ date invalide, connaît les mois courts et les années bissextiles, et     │
 * │ accepte des bornes. C'est aussi ce que `<input type="date">` du          │
 * │ back-office fait sur un téléphone : la parité est dans le sélecteur.     │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("aucun jour fabriqué en UTC", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────┐
   * │ `new Date().toISOString().split("T")[0]` N'EST PAS LE JOUR D'ICI.    │
   * │                                                                      │
   * │ Kinshasa est à UTC+1 : à 23h30, le jour universel a déjà changé. Un  │
   * │ mouvement saisi à cette heure se rangerait au LENDEMAIN, et sortirait│
   * │ du rapport du jour où il a été fait. Ce dépôt a déjà payé ce piège   │
   * │ trois fois - sur les bornes des rapports, sur l'arrêté des créances, │
   * │ et sur une vingtaine de sites serveur en septembre.                  │
   * │                                                                      │
   * │ `jourISO` de `data/dates` construit le jour sur les composantes      │
   * │ LOCALES, et `dateDepuisJourISO` le relit de même.                    │
   * └──────────────────────────────────────────────────────────────────────┘
   *
   * ⚠ Un `toISOString()` ENTIER reste légitime : c'est ainsi qu'un horodatage
   * voyage vers le serveur. Seul son DÉCOUPAGE en jour est interdit.
   */
  const JOUR_EN_UTC = /\.toISOString\(\)\s*\.\s*(?:split|slice|substring|substr)\s*\(/;

  it("aucun fichier ne découpe un `toISOString()` pour en tirer un jour", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      const m = code.match(JOUR_EN_UTC);
      if (m) fautifs.push(`${relative(RACINE, f)} : ${m[0]}`);
    }
    // Employer `jourISO(d)`, qui lit les composantes locales.
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou VOIT le découpage, et laisse passer l'horodatage entier", () => {
    // Sans cette vérification, un motif trop étroit passerait au vert sur le
    // défaut même qu'il existe pour attraper - ce dépôt s'est fait prendre
    // trois fois par un balayage qui ne balayait rien.
    expect(JOUR_EN_UTC.test('d.toISOString().split("T")[0]')).toBe(true);
    expect(JOUR_EN_UTC.test("d.toISOString().slice(0, 10)")).toBe(true);
    expect(JOUR_EN_UTC.test("new Date().toISOString().substring(0, 10)")).toBe(true);
    // Ce qui voyage entier n'est pas concerné.
    expect(JOUR_EN_UTC.test("occurred_at: o.occurredAt.toISOString()")).toBe(false);
    expect(JOUR_EN_UTC.test("jourISO(new Date())")).toBe(false);
  });
});

describe("aucune date saisie au clavier", () => {
  /** Un `placeholder` qui annonce un format de date : « AAAA-MM-JJ », « 2026-12-31 ». */
  const GABARIT_DATE = /placeholder=("|')\s*(AAAA-MM-JJ|JJ\/MM\/AAAA|\d{4}-\d{2}-\d{2})\s*\1/;

  it("aucun champ de texte ne demande une date", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      const m = code.match(GABARIT_DATE);
      if (m) fautifs.push(`${relative(RACINE, f)} : ${m[0]}`);
    }
    // Employer `ChampDate`, qui ouvre le sélecteur du système.
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou VOIT un champ de date déguisé en texte", () => {
    // Sans cette vérification, resserrer le motif pourrait le rendre aveugle
    // sans que rien ne le signale.
    expect(GABARIT_DATE.test('<Input placeholder="AAAA-MM-JJ" />')).toBe(true);
    expect(GABARIT_DATE.test('<Input placeholder="2026-12-31" />')).toBe(true);
    // Un placeholder ordinaire n'est pas concerné.
    expect(GABARIT_DATE.test('<Input placeholder="Rechercher un client" />')).toBe(false);
    expect(GABARIT_DATE.test('<Input placeholder="0,00" />')).toBe(false);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UNE FEUILLE NE S'EMPILE PAS SUR UNE FEUILLE.                            │
 * │                                                                          │
 * │ `Sheet` est un `Modal` de React Native : en ouvrir un second par-dessus  │
 * │ donne un voile sur un voile, deux `onRequestClose` qui se disputent le   │
 * │ bouton retour d'Android, et sur certaines versions rien qui monte du     │
 * │ tout. La règle est écrite dans `sheet.tsx` depuis le lot 6 ; ce qui      │
 * │ manquait, c'est ce qui l'empêche de se reperdre.                         │
 * │                                                                          │
 * │ Car `ChampSelect` ouvre SA feuille. Il est donc juste sur un écran plein │
 * │ et faux dans un formulaire en feuille - les trois du stock -, où l'on    │
 * │ pose `DeclencheurSelect` et où l'on échange le panneau. Rien ne          │
 * │ distinguait les deux situations à la relecture, et le défaut ne se voit  │
 * │ pas au type-check : c'est du JSX parfaitement valide.                    │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("aucune feuille dans une feuille", () => {
  /** Le fichier rend-il lui-même une feuille ? */
  function rendUneFeuille(code: string): boolean {
    return /<Sheet[\s>]/.test(code);
  }

  /** Le fichier pose-t-il un champ de choix qui ouvre SA propre feuille ? */
  function poseUnChampSelect(code: string): boolean {
    return /<ChampSelect[\s>]/.test(code);
  }

  it("aucun fichier ne pose un `ChampSelect` dans sa propre feuille", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (rendUneFeuille(code) && poseUnChampSelect(code)) {
        fautifs.push(relative(RACINE, f));
      }
    }
    // Le remède : `DeclencheurSelect` plus un panneau `ListeChoix` dans la
    // feuille déjà ouverte. Voir `features/stock/feuille-mouvement.tsx`.
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou VOIT les deux ensemble, et laisse passer chacun seul", () => {
    // Sans cette vérification, une expression trop stricte passerait au vert
    // sur le défaut même qu'elle doit attraper - ce que ce dépôt a déjà payé
    // sur le balayage des écritures en masse.
    expect(rendUneFeuille("<Sheet ouvert onFermer={f}>")).toBe(true);
    expect(poseUnChampSelect("<ChampSelect valeur={v} />")).toBe(true);
    // `champ-select.tsx` lui-même rend la feuille SANS poser le champ : c'est
    // lui qui le définit, et il doit rester conforme.
    expect(poseUnChampSelect("export function ChampSelect({ valeur }) {")).toBe(false);
    // Un déclencheur n'ouvre rien : il est légitime dans une feuille.
    expect(poseUnChampSelect("<DeclencheurSelect libelle={l} />")).toBe(false);
  });
});

describe("aucun bandeau d'envoi sans issue", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────┐
   * │ ANNONCER UNE ATTENTE SANS OFFRIR D'EN SORTIR EST UN CUL-DE-SAC.      │
   * │                                                                      │
   * │ Une vingtaine d'écrans écrivaient qu'une opération attendait son     │
   * │ envoi, et pas un ne proposait de l'envoyer : le marchand devait      │
   * │ deviner qu'il existe un écran « Synchronisation », le trouver dans   │
   * │ le tiroir, y aller, et revenir. Sur une feuille de comptage, revenir │
   * │ voulait dire perdre son filtre et sa position dans deux cents        │
   * │ lignes.                                                              │
   * │                                                                      │
   * │ Le remède est `BandeauEnvoi` de `features/sync/`, qui décide du      │
   * │ bouton depuis l'`EtatEnvoi` - et ne le pose JAMAIS sur un blocage,   │
   * │ où synchroniser ne sert à rien. Cette moitié-là de la règle est      │
   * │ tenue par `features/sync/bandeau.test.ts`.                           │
   * └──────────────────────────────────────────────────────────────────────┘
   */

  /** Le contenu de chaque `<Banner … />`, chevrons équilibrés. */
  function bandeaux(code: string): string[] {
    const sortie: string[] = [];
    let i = code.indexOf("<Banner");
    while (i !== -1) {
      let profondeur = 0;
      let j = i;
      for (; j < code.length; j++) {
        const c = code[j];
        if (c === "{") profondeur++;
        else if (c === "}") profondeur--;
        else if (c === ">" && profondeur === 0) break;
      }
      sortie.push(code.slice(i, j + 1));
      i = code.indexOf("<Banner", j + 1);
    }
    return sortie;
  }

  const ANNONCE_UN_ENVOI =
    /attend(?:ent)? (?:son|leur|un) envoi|en attente d(?:'|&apos;)envoi|pas encore envoy/i;
  const OFFRE_UNE_ISSUE = /\baction=\{/;

  it("aucun `Banner` littéral n'annonce une attente d'envoi sans action", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      for (const b of bandeaux(code)) {
        if (ANNONCE_UN_ENVOI.test(b) && !OFFRE_UNE_ISSUE.test(b)) {
          fautifs.push(relative(RACINE, f));
          break;
        }
      }
    }
    // Employer `<BandeauEnvoi envoi titre consequence />`, qui décide seul.
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou VOIT le défaut, et laisse passer le remède", () => {
    // Sans cette vérification, un motif trop étroit passerait au vert sur le
    // défaut même qu'il existe pour attraper - ce dépôt s'est fait prendre
    // trois fois par un balayage qui ne balayait rien.
    const fautif = '<Banner tone="warning" title="Une opération attend son envoi" />';
    expect(bandeaux(fautif)).toHaveLength(1);
    expect(ANNONCE_UN_ENVOI.test(fautif)).toBe(true);
    expect(OFFRE_UNE_ISSUE.test(fautif)).toBe(false);

    expect(ANNONCE_UN_ENVOI.test('title="Ce retour attend son envoi"')).toBe(true);
    expect(ANNONCE_UN_ENVOI.test('title="Session créée, pas encore envoyée"')).toBe(true);

    // Un `BandeauEnvoi` n'est pas un `Banner` littéral : il décide seul.
    expect(bandeaux('<BandeauEnvoi envoi={e} titre="attend son envoi" />')).toEqual([]);
    // Un bandeau qui parle d'autre chose n'est pas concerné.
    expect(ANNONCE_UN_ENVOI.test('<Banner title="Le Z sort tout de suite" />')).toBe(false);
    // Et un bandeau qui offre son issue passe.
    expect(
      OFFRE_UNE_ISSUE.test(
        '<Banner title="attend son envoi" action={{ label: "x", onPress: f }} />'
      )
    ).toBe(true);
  });
});

describe("aucun détour par l'écran Synchronisation pour synchroniser", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────┐
   * │ ON SYNCHRONISE SUR PLACE, DEPUIS L'ÉCRAN QUI L'ANNONCE.              │
   * │                                                                      │
   * │ `useSynchronisation().lancer("bandeau")` fait le cycle sans quitter  │
   * │ la page, et l'écran se relit tout seul. Y renvoyer par navigation    │
   * │ coûte un aller-retour, et sur une liste filtrée le retour ne ramène  │
   * │ ni le filtre ni la position.                                         │
   * └──────────────────────────────────────────────────────────────────────┘
   *
   * ⚠ L'écran reste une DESTINATION légitime : on y va pour VOIR l'état par
   * table et la file d'attente. C'est `navigation/menu.ts` qui porte cette
   * entrée de tiroir, et lui seul.
   */
  // ⚠ Pas `[^)]*` : le chemin porte lui-même une parenthèse (`/(app)/…`), et
  // la classe s'y arrête. Le test de morsure ci-dessous l'a attrapé.
  const NAVIGUE_VERS_LA_SYNC =
    /router\.(?:push|replace)\([^;]{0,160}appareil\/synchronisation/;

  it("aucun écran n'y navigue pour lancer un cycle", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const chemin = relative(RACINE, f);
      if (chemin === "navigation/menu.ts") continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (NAVIGUE_VERS_LA_SYNC.test(code)) fautifs.push(chemin);
    }
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou VOIT la navigation, et laisse passer l'entrée de menu", () => {
    expect(
      NAVIGUE_VERS_LA_SYNC.test('onPress: () => router.push("/appareil/synchronisation")')
    ).toBe(true);
    expect(
      NAVIGUE_VERS_LA_SYNC.test('router.replace("/(app)/appareil/synchronisation")')
    ).toBe(true);
    // Une entrée de menu déclare un `href`, elle ne navigue pas.
    expect(
      NAVIGUE_VERS_LA_SYNC.test('{ href: "/(app)/appareil/synchronisation" }')
    ).toBe(false);
  });
});

/**
 * Le registre d'icônes est DÉRIVÉ, et il doit le rester.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ `Table` VIVAIT DANS LE FICHIER ENGENDRÉ, ET NULLE PART AILLEURS.        │
 * │                                                                          │
 * │ Il avait été ajouté à la main dans `icons/registre.ts`, contre la        │
 * │ consigne écrite en tête de ce fichier. La première régénération l'a      │
 * │ donc effacé, et `features/export/feuille-format` a cessé de compiler -   │
 * │ dans une commande dont l'auteur n'avait aucune raison de soupçonner      │
 * │ qu'elle RETIRAIT quelque chose.                                          │
 * │                                                                          │
 * │ Ce test compare les deux listes. Il n'exige pas de lancer le             │
 * │ générateur : il lit sa table de demandes et l'export du registre, ce qui │
 * │ suffit à voir une entrée qui n'existe que d'un côté.                     │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("le registre d'icônes ne diverge pas de son générateur", () => {
  const registre = readFileSync(join(RACINE, "ui/icons/registre.ts"), "utf8");
  const generateur = readFileSync(
    resolve(RACINE, "../scripts/generer-registre-icones.mjs"),
    "utf8"
  );

  const demandes = new Set(
    (sansCommentaires(
      generateur.slice(
        generateur.indexOf("const DEMANDES"),
        generateur.indexOf("];", generateur.indexOf("const DEMANDES"))
      )
    ).match(/"([A-Za-z0-9]+)"/g) ?? []).map((m) => m.replaceAll('"', ""))
  );

  const importes = new Set(
    (registre.match(/^import (\w+) from "lucide-react-native\/icons\//gm) ?? []).map(
      (l) => l.replace(/^import (\w+).*/, "$1")
    )
  );

  it("le balayage MORD", () => {
    // Un balayage qui ne trouve rien passe et ne prouve rien : ce dépôt l'a
    // déjà payé sur `test_bulk_write_visibility` et `test_users_scope`.
    expect(demandes.size).toBeGreaterThan(50);
    expect(importes.size).toBeGreaterThan(50);
  });

  it("chaque icône du registre est DEMANDÉE par le générateur", () => {
    const orphelines = [...importes].filter((n) => !demandes.has(n));
    expect(orphelines).toEqual([]);
  });

  it("chaque icône demandée est bien dans le registre", () => {
    const manquantes = [...demandes].filter((n) => !importes.has(n));
    expect(manquantes).toEqual([]);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ L'ÉCRAN D'ERREUR NE DÉPEND DE RIEN, ET C'EST TOUTE SA VALEUR.           │
 * │                                                                          │
 * │ Il est posé à la RACINE, au-dessus de `ThemeProvider`, de               │
 * │ `DatabaseProvider` et de `SessionProvider` : il doit rendre alors même   │
 * │ que l'un des trois est ce qui a levé. Un `useTheme()` y relèverait       │
 * │ aussitôt, et React remplacerait l'écran blanc par un écran blanc.        │
 * │                                                                          │
 * │ Rien ne le signalerait : le fichier compile, les tests passent, et le    │
 * │ défaut ne se voit que le jour où un fournisseur lève - c'est-à-dire      │
 * │ exactement le jour où cet écran est la seule chose qui reste.            │
 * │                                                                          │
 * │ D'où ce test. Il verrouille une ABSENCE, et une absence ne se défend     │
 * │ pas autrement.                                                           │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("l'écran d'erreur ne dépend d'aucun fournisseur", () => {
  const chemin = join(RACINE, "ui/ecran-erreur.tsx");
  const code = commentairesBlanchis(readFileSync(chemin, "utf8"));

  it("le balayage MORD", () => {
    expect(existsSync(chemin)).toBe(true);
    // Le fichier doit bien contenir le composant qu'on prétend éprouver.
    expect(code).toContain("export function EcranErreur");
  });

  it("il ne lit ni le thème ni aucun contexte", () => {
    // `useTheme` tire `ThemeProvider` ; les trois autres tirent la base, la
    // session et les toasts. Aucun n'est monté quand la racine lève.
    for (const interdit of ["useTheme", "useSession", "useToast", "useDatabase"]) {
      expect(code).not.toContain(interdit);
    }
  });

  it("il n'importe pas le barrel `@/ui`", () => {
    // Le barrel réexporte `Text`, `Button`, `Screen`… qui lisent tous le
    // thème. Un seul import suffirait à rouvrir le défaut.
    expect(code).not.toMatch(/from "@\/ui"/);
    expect(code).not.toMatch(/from "\.\/index"/);
  });

  it("il ne lit que les palettes et l'échelle de texte, à la source", () => {
    // Les deux seules dépendances tolérées, et elles sont PURES : ni `tokens.ts`
    // ni `typographie.ts` n'importent quoi que ce soit. C'est aussi la seule
    // exception du dépôt à « pas de couleur en dur », puisqu'il n'y a pas de
    // thème pour les servir.
    expect(code).toMatch(/import \{ PALETTES \} from "\.\/tokens"/);
    const imports = [...code.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    expect(imports.sort()).toEqual(["./tokens", "./typographie", "react-native"]);
    for (const pur of ["tokens.ts", "typographie.ts"]) {
      const source = sansCommentaires(readFileSync(join(RACINE, "ui", pur), "utf8"));
      expect(source).not.toMatch(/^\s*import\b/m);
    }
  });

  it("il est posé aux DEUX endroits", () => {
    // La racine attrape un fournisseur qui lève ; `(app)` attrape un écran
    // sans démonter le panier du caissier. Il faut les deux, et c'est le
    // câblage qu'on oublie.
    const racine = commentairesBlanchis(readFileSync(join(RACINE, "app/_layout.tsx"), "utf8"));
    expect(racine).toMatch(/export \{ EcranErreur as ErrorBoundary \}/);

    const app = commentairesBlanchis(
      readFileSync(join(RACINE, "app/(app)/_layout.tsx"), "utf8")
    );
    expect(app).toMatch(/screenErrorBoundary:\s*EcranErreur/);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UN NOM DE GLYPHE EST UN `IconName`, JAMAIS UNE CHAÎNE.                  │
 * │                                                                          │
 * │ `TRANSITION_DEPENSE.submit.icone` était typé `string` et valait `"Send"`,│
 * │ qui n'était PAS dans le registre. `icon.tsx` fait                        │
 * │ `const Glyphe = LUCIDE[name]` puis `<Glyphe …/>` : le glyphe valait      │
 * │ `undefined`, React levait « Element type is invalid », et faute de       │
 * │ garde-fou de rendu l'arbre ENTIER était démonté. ECRAN BLANC sur toute   │
 * │ dépense synchronisée en brouillon, c'est-à-dire sur le seul écran qui    │
 * │ porte la réimpression de son reçu.                                      │
 * │                                                                          │
 * │ Rien ne pouvait l'attraper : le champ était `string`, donc `tsc` n'avait │
 * │ rien à dire, et l'appel portait le seul `as IconName` du dépôt, qui      │
 * │ désactivait la seule vérification qui restait.                           │
 * │                                                                          │
 * │ Ce test vise donc la CAUSE et non le symptôme, par trois bouts : le      │
 * │ champ doit être typé, le cast qui le contournait est proscrit, et tout   │
 * │ nom littéral doit exister dans le registre - cette dernière règle étant  │
 * │ la ceinture pour le jour où un cast reviendra par une autre porte.       │
 * │                                                                          │
 * │ Le test existant juste au-dessus compare registre et GÉNÉRATEUR : il ne  │
 * │ dit rien des USAGES, et c'est par là que le défaut est passé.            │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("tout nom de glyphe est un IconName valide", () => {
  const sources = fichiers(RACINE).filter((f) => !f.endsWith("icons/registre.ts"));

  /**
   * Le registre est lu en TEXTE, jamais importé : un import tirerait les 96
   * modules de `lucide-react-native` dans un test qui n'a besoin que de noms.
   */
  const connus = new Set(
    (readFileSync(join(RACINE, "ui/icons/registre.ts"), "utf8").match(
      /^import (\w+) from "lucide-react-native\/icons\//gm
    ) ?? []).map((l) => l.replace(/^import (\w+).*/, "$1"))
  );

  /** Les quatre props et les deux champs de table qui portent un glyphe. */
  const CHAMPS = String.raw`icon|icone|leftIcon|rightIcon`;

  /**
   * ⚠ `icon` ne porte PAS toujours un glyphe : `ui/button.tsx` et
   * `ui/stat-strip.tsx` ont un champ `icon: keyof Palette` qui porte la COULEUR
   * de l'icône. Un garde-fou qui crie sur du code légitime finit désactivé, et
   * on perd le contrôle avec lui. On écarte donc les clés de palette, lues à la
   * source plutôt que recopiées : aucun glyphe lucide ne s'appelle
   * `mutedForeground`, donc l'exception ne peut rien laisser passer.
   */
  const JETONS = new Set(Object.keys(PALETTES.light));

  it("le balayage MORD", () => {
    // Un balayage qui ne trouve rien passe et ne prouve rien : ce dépôt l'a
    // déjà payé cinq fois.
    expect(connus.size).toBeGreaterThan(80);
    expect(sources.length).toBeGreaterThan(200);
    const porteurs = sources.filter((f) =>
      new RegExp(String.raw`\b(${CHAMPS})\s*[:=]`).test(commentairesBlanchis(readFileSync(f, "utf8")))
    );
    expect(porteurs.length).toBeGreaterThan(30);
  });

  it("aucun champ de glyphe n'est déclaré `string`", () => {
    const fautifs: string[] = [];
    for (const f of sources) {
      const code = commentairesBlanchis(readFileSync(f, "utf8"));
      // `icone: string` dans une déclaration de type ou d'interface. C'est la
      // forme EXACTE du défaut : le champ accepte alors n'importe quel mot.
      for (const m of code.matchAll(new RegExp(String.raw`\b(${CHAMPS})\??\s*:\s*string\b`, "g"))) {
        const ligne = code.slice(0, m.index).split("\n").length;
        fautifs.push(`${relative(RACINE, f)}:${ligne} - ${m[0]}`);
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("aucun cast vers IconName", () => {
    // Un cast dit au compilateur « fais-moi confiance » sur la seule chose
    // qu'il savait vérifier. Si un champ doit être converti, c'est sa
    // DÉCLARATION qu'il faut corriger.
    const fautifs: string[] = [];
    for (const f of sources) {
      const code = commentairesBlanchis(readFileSync(f, "utf8"));
      for (const m of code.matchAll(/\bas\s+IconName\b/g)) {
        const ligne = code.slice(0, m.index).split("\n").length;
        fautifs.push(`${relative(RACINE, f)}:${ligne}`);
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("tout nom littéral existe dans le registre", () => {
    const fautifs: string[] = [];
    for (const f of sources) {
      const code = commentairesBlanchis(readFileSync(f, "utf8"));
      const motif = new RegExp(
        String.raw`\b(${CHAMPS})\s*[:=]\s*"([^"]+)"`,
        "g"
      );
      for (const m of code.matchAll(motif)) {
        const nom = m[2];
        // Le préfixe `ion:` est l'autre famille, et il est OBLIGATOIRE
        // justement pour qu'on puisse la distinguer ici sans ambiguïté.
        if (nom.startsWith("ion:")) continue;
        if (connus.has(nom)) continue;
        if (JETONS.has(nom)) continue;
        const ligne = code.slice(0, m.index).split("\n").length;
        fautifs.push(`${relative(RACINE, f)}:${ligne} - « ${nom} » absent du registre`);
      }
    }
    expect(fautifs).toEqual([]);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UN FORMULAIRE D'AUTHENTIFICATION SE CENTRE, IL NE SE COLLE PAS EN HAUT. │
 * │                                                                          │
 * │ Ces écrans n'ont RIEN d'autre à l'écran : quatre champs de connexion sur │
 * │ un téléphone haut laissaient les deux tiers du bas vides, et le bloc     │
 * │ paraissait tombé là plutôt que posé. Le remède qui vient à l'esprit est  │
 * │ une marge de tête (`mt-10`, `pt-8`) : elle centre à l'oeil sur le        │
 * │ terminal de celui qui l'écrit, et décale tous les autres - c'est         │
 * │ exactement ce que les quatre écrans portaient.                           │
 * │                                                                          │
 * │ Le centrage appartient donc à `Screen`, qui connaît la hauteur réelle,   │
 * │ et non à l'écran, qui ne la connaît pas.                                 │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("le parcours d'authentification centre son contenu", () => {
  /** L'ouverture de chaque `<Screen …>`, attributs compris. */
  function balisesEcran(code: string): string[] {
    return [...code.matchAll(/<Screen\b[^>]*>/g)].map((m) => m[0]);
  }

  /**
   * `HorsLigneBloquant` porte son propre centrage (`flex-1 items-center
   * justify-center`), et c'est écrit dans son fichier : ajouter `centre` sur le
   * `Screen` qui l'enveloppe serait une redondance posée pour faire passer un
   * test.
   *
   * ┌────────────────────────────────────────────────────────────────────────┐
   * │ ⚠ LA CLAUSE `justify-center` A ÉTÉ RETIRÉE, ET C'EST UN RESSERREMENT.  │
   * │                                                                        │
   * │ Elle couvrait les deux écrans de code PIN, qui centraient à la main    │
   * │ dans un `Screen` non défilant - le pavé numérique avait besoin de sa   │
   * │ hauteur. Ces deux écrans ont disparu avec le code de l'application :   │
   * │ `(auth)/pin.tsx` est supprimé, `(locked)/unlock.tsx` prend le vrai     │
   * │ prop `centre`.                                                         │
   * │                                                                        │
   * │ La garder serait pire que l'ôter. Ses seuls satisfaisants restants     │
   * │ sont INCIDENTS : le rond d'icône de `unlock.tsx` et une case à cocher  │
   * │ de `inscription/etablissement.tsx`, deux `justify-center` qui ne       │
   * │ centrent pas une page. Elle laisserait donc passer au vert un écran    │
   * │ réellement collé en haut, pour une raison qui n'est pas la sienne -    │
   * │ le motif que ce fichier combat partout ailleurs.                       │
   * └────────────────────────────────────────────────────────────────────────┘
   */
  const centreAutrement = (code: string): boolean =>
    code.includes("HorsLigneBloquant");

  /**
   * ┌────────────────────────────────────────────────────────────────────────┐
   * │ LA PRÉSENTATION N'EST PAS UN FORMULAIRE.                              │
   * │                                                                        │
   * │ Ce garde-fou vise les écrans dont le CONTENU EST LA PAGE : quatre      │
   * │ champs de connexion sur un téléphone haut, qui paraissent tombés là    │
   * │ plutôt que posés. `app/(auth)/bienvenue.tsx` est l'inverse - un pager  │
   * │ horizontal pleine hauteur, surmonté d'une barre et suivi d'un pied     │
   * │ fixe. Le centrer empêcherait son corps de remplir la fenêtre, donc de  │
   * │ paginer sur une page entière : le balayage s'arrêterait entre deux     │
   * │ vues. C'est chaque VUE qui empile sa maquette et son texte sur toute   │
   * │ la hauteur, dans `carrousel.tsx`.                                      │
   * │                                                                        │
   * │ ⚠ L'EXCEPTION EST LE SEUL VERROU, ET SA NOTE AFFIRMAIT LE CONTRAIRE.   │
   * │ Elle disait que le test « passerait quand même, les vues contenant     │
   * │ `justify-center` ». C'était faux, et depuis toujours : `centreAutrement`│
   * │ lit le fichier BALAYÉ, c'est-à-dire `bienvenue.tsx`, lequel n'a jamais │
   * │ porté ce mot - `carrousel.tsx` vit dans `features/`, que ce balayage   │
   * │ ne visite pas. Retirer l'exception fait donc réellement échouer la     │
   * │ suite. Le principe qu'elle défendait reste bon : une exception nommée  │
   * │ dit POURQUOI, là où un balayage vert par accident ne dit rien.         │
   * └────────────────────────────────────────────────────────────────────────┘
   */
  const EXCEPTIONS = ["app/(auth)/bienvenue.tsx"];
  const exempte = (f: string): boolean =>
    EXCEPTIONS.some((e) => relative(RACINE, f).endsWith(e));

  it("l'exception nommée désigne un fichier qui existe", () => {
    // Une exception posée sur un chemin faux n'exempte rien et ne se voit
    // pas : elle laisse simplement le garde-fou crier ailleurs.
    for (const e of EXCEPTIONS) {
      expect(existsSync(join(RACINE, e))).toBe(true);
    }
  });

  it("aucun écran de connexion ou d'inscription ne laisse son contenu en haut", () => {
    const fautifs: string[] = [];
    let balayees = 0;

    for (const groupe of ["(auth)", "(locked)"]) {
      for (const f of fichiers(join(RACINE, "app", groupe))) {
        if (exempte(f)) continue;
        const code = sansCommentaires(readFileSync(f, "utf8"));
        for (const balise of balisesEcran(code)) {
          balayees += 1;
          if (!/\bcentre\b/.test(balise) && !centreAutrement(code)) {
            fautifs.push(`${relative(RACINE, f)} : ${balise}`);
          }
        }
      }
    }

    // Un balayage qui ne balaie rien passe au vert et ne prouve rien : c'est le
    // piège que ce dépôt a déjà payé trois fois.
    expect(balayees).toBeGreaterThan(4);
    expect(fautifs).toEqual([]);
  });

  it("aucune marge de tête ne rattrape le centrage à la main", () => {
    // `mt-10` sur le titre de la connexion et `pt-8` sur la reprise
    // d'enrôlement : les deux décalaient le bloc SOUS l'axe une fois le
    // centrage posé, et c'est la première chose qu'on remet par réflexe.
    const fautifs: string[] = [];
    for (const groupe of ["(auth)", "(locked)"]) {
      for (const f of fichiers(join(RACINE, "app", groupe))) {
        if (exempte(f)) continue;
        const code = sansCommentaires(readFileSync(f, "utf8"));
        const m = code.match(/\b(?:mt|pt|my|py)-(?:8|10|12|16|20|24)\b/);
        if (m) fautifs.push(`${relative(RACINE, f)} : ${m[0]}`);
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("le balayage MORD sur un `Screen` non centré", () => {
    const nu = "<Screen scroll>";
    const centre = "<Screen scroll centre>";
    expect(balisesEcran(`${nu}<Text />`)).toEqual([nu]);
    expect(/\bcentre\b/.test(nu)).toBe(false);
    expect(/\bcentre\b/.test(centre)).toBe(true);
    // `centered`, `centre-ville` ou un `className` qui contient le mot ne
    // doivent pas être pris pour le prop : la frontière de mot les écarte, et
    // c'est un souligné qui avait fait passer le garde-fou des écritures en
    // masse sur le site même qu'il devait attraper.
    expect(/\bcentre\b/.test('<Screen className="items-center">')).toBe(false);
  });

  it("`Screen` apparie `flexGrow` et `justifyContent`, et il le faut", () => {
    const code = readFileSync(join(RACINE, "ui", "screen.tsx"), "utf8");
    // `justifyContent` SEUL, sur un conteneur dimensionné par son contenu, ne
    // centre jamais rien. Et sans `flexGrow`, un contenu plus haut que l'écran
    // n'aurait pas de quoi remplir son conteneur : la répartition d'espace
    // libre le décalerait hors du défilement, donc le haut du formulaire
    // deviendrait inatteignable.
    expect(code).toMatch(/flexGrow: 1, justifyContent: "center"/);
  });
});

describe("la synchronisation automatique ne s'impose pas", () => {
  const SYNC = join(RACINE, "features", "sync");
  const sources = fichiers(SYNC);

  it("le balayage balaie bien quelque chose", () => {
    // Un balayage qui ne trouve rien passe au vert et ne prouve rien : le
    // dépôt s'est déjà fait prendre trois fois.
    expect(sources.length).toBeGreaterThan(5);
  });

  it("aucun toast n'échappe à `doitNotifier`", () => {
    // ┌──────────────────────────────────────────────────────────────────┐
    // │ UNE ORIGINE AUTOMATIQUE NE PARLE JAMAIS.                        │
    // │                                                                  │
    // │ Cinq déclencheurs partent tout seuls. Si l'un d'eux annonçait    │
    // │ son résultat, un marchand en zone morte recevrait un bandeau     │
    // │ toutes les minutes, et un marchand connecté un « Synchronisation │
    // │ terminée » après chaque vente. À ce rythme on cesse de lire les  │
    // │ toasts, y compris celui qui comptait.                            │
    // └──────────────────────────────────────────────────────────────────┘
    // Le contrôle est à la LIGNE et non au fichier : un fichier qui garde un
    // toast et en laisse un autre nu passerait un contrôle par fichier, et
    // c'est exactement la forme que prendrait l'oubli.
    const fautifs: string[] = [];
    for (const f of sources) {
      const lignes = sansCommentaires(readFileSync(f, "utf8")).split("\n");
      lignes.forEach((ligne, i) => {
        if (!/toast\.(succes|erreur|info)\s*\(/.test(ligne)) return;
        if (!/doitNotifier\s*\(/.test(ligne)) fautifs.push(`${relative(RACINE, f)}:${i + 1}`);
      });
    }
    expect(fautifs).toEqual([]);
  });

  it("le balayage MORD sur un toast non gardé", () => {
    const garde = 'if (doitNotifier(depuis)) toast.succes("fini");';
    const nu = 'toast.succes("fini");';
    const appel = /toast\.(succes|erreur|info)\s*\(/;
    expect(appel.test(nu)).toBe(true);
    expect(/doitNotifier\s*\(/.test(nu)).toBe(false);
    expect(/doitNotifier\s*\(/.test(garde)).toBe(true);
  });

  it("aucune cadence par `setInterval`", () => {
    // Un intervalle qui dérive pendant qu'un cycle tourne empile les réveils,
    // et rien ne le signale : la cadence passe par un `setTimeout`
    // reprogrammé après chaque cycle, dont on connaît toujours le seul
    // exemplaire vivant.
    const fautifs = sources
      .filter((f) => /\bsetInterval\s*\(/.test(sansCommentaires(readFileSync(f, "utf8"))))
      .map((f) => relative(RACINE, f));
    expect(fautifs).toEqual([]);
  });

  it("le balayage MORD sur un `setInterval`", () => {
    expect(/\bsetInterval\s*\(/.test("const t = setInterval(tic, 1000);")).toBe(true);
    expect(/\bsetInterval\s*\(/.test("const t = setTimeout(tic, 1000);")).toBe(false);
  });

  it("aucun fichier ne pose un minuteur sans jamais en nettoyer aucun", () => {
    // Un `setTimeout` sans aucun `clearTimeout` dans le même fichier survit au
    // démontage : le fournisseur est démonté à CHAQUE verrouillage, et un
    // réveil orphelin solliciterait un contexte qui n'existe plus.
    //
    // ⚠ La portée de ce contrôle est le FICHIER, et il faut le dire : il
    // attrape un module qui ne nettoie jamais rien, pas un nettoyage oublié
    // parmi plusieurs. Mesuré : retirer UN `clearTimeout` sur trois le laisse
    // au vert. C'est le test du fournisseur qui juge le démontage réel.
    const fautifs: string[] = [];
    for (const f of sources) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!/\bsetTimeout\s*\(/.test(code)) continue;
      if (!/\bclearTimeout\s*\(/.test(code)) fautifs.push(relative(RACINE, f));
    }
    expect(fautifs).toEqual([]);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UN CHAMP FACULTATIF QUE PERSONNE NE PASSE NE LÈVE RIEN.                  │
 * │                                                                          │
 * │ `ContexteTicket` déclarait `gainFidelite` et `cagnotteRestante` depuis   │
 * │ l'origine, et aucun appelant ne les fournissait : le bloc fidélité du    │
 * │ ticket ne sortait QUE lorsque de la cagnotte était dépensée, et le       │
 * │ client rattaché qui venait lire son cumul ne le trouvait nulle part.     │
 * │                                                                          │
 * │ Le type-check ne peut pas le voir - les deux champs sont facultatifs -   │
 * │ et la relecture du ticket non plus : il les lit correctement. Le défaut  │
 * │ est chez l'APPELANT, et il s'y voit par une absence.                     │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("le ticket de vente annonce le cumul du client", () => {
  /** Le fichier compose-t-il le document d'une vente ? */
  function decritUnTicket(code: string): boolean {
    return /donneesTicketVente\(/.test(code);
  }

  /** Y passe-t-il la cagnotte du client ? */
  function passeLeSolde(code: string): boolean {
    return /cagnotteRestante\s*:/.test(code);
  }

  it("tout appelant de `donneesTicketVente` passe `cagnotteRestante`", () => {
    const fautifs: string[] = [];
    let balayes = 0;
    for (const f of fichiers(RACINE)) {
      const chemin = relative(RACINE, f);
      // Le module qui DÉFINIT le contexte n'est pas un appelant.
      if (chemin.endsWith("features/pos/ticket.ts")) continue;
      if (chemin.includes(".test.")) continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!decritUnTicket(code)) continue;
      balayes += 1;
      if (!passeLeSolde(code)) fautifs.push(chemin);
    }
    // ⚠ Un balayage qui ne balaie RIEN passe au vert et ne prouve rien : ce
    // dépôt l'a déjà payé trois fois.
    expect(balayes).toBeGreaterThan(0);
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou MORD sur un appelant muet, et laisse passer le bavard", () => {
    expect(decritUnTicket("donnees: donneesTicketVente({ reference, etat })")).toBe(true);
    expect(passeLeSolde("donnees: donneesTicketVente({ reference, etat })")).toBe(false);
    expect(passeLeSolde("cagnotteRestante: cagnotteApresVente(a, b, c),")).toBe(true);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LA DÉCONNEXION N'A QU'UN SEUL CHEMIN, ET UNE SEULE MAIN EFFACE.         │
 * │                                                                          │
 * │ Se déconnecter d'un compte X puis se connecter avec un compte Y          │
 * │ FUSIONNAIT les deux établissements dans la même base : aucune table      │
 * │ tirée ne porte de colonne de locataire, et les curseurs de tirage de X   │
 * │ faisaient répondre « rien de neuf » sur des tables que Y n'avait jamais  │
 * │ tirées - son catalogue ne descendait donc jamais, sans le moindre        │
 * │ message.                                                                 │
 * │                                                                          │
 * │ Rien de tout cela ne se voit à l'exécution. Un `logout()` direct remis   │
 * │ dans un écran ne lève pas : il court-circuite simplement l'envoi et le   │
 * │ nettoyage, et le défaut revient sur le terminal d'un marchand.           │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("la déconnexion passe par un seul chemin", () => {
  /**
   * Deux exceptions, chacune pour une raison NOMMÉE.
   *
   * `session/provider.tsx` DÉFINIT `logout` : il n'en est pas un appelant.
   *
   * `app/(locked)/reprise.tsx` appelle `logout` à dessein, et passer par la
   * modale y serait un DÉFAUT : à cet instant la session est celle du nouveau
   * compte, et la file d'attente appartient à l'ancien. Synchroniser pousserait
   * les opérations de X sous le jeton de Y, c'est-à-dire exactement la fusion
   * qu'on ferme. On abandonne la session sans rien envoyer et sans rien
   * effacer, pour que l'ancien propriétaire puisse revenir.
   */
  const EXCEPTIONS = ["session/provider.tsx", "app/(locked)/reprise.tsx"];

  it("aucun écran ne prend `logout` de `useSession()`", () => {
    const fautifs: string[] = [];
    let balayes = 0;

    for (const f of fichiers(RACINE)) {
      const chemin = relative(RACINE, f);
      if (chemin.endsWith("session/deconnexion.tsx")) continue;
      if (EXCEPTIONS.some((e) => chemin.endsWith(e))) continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      balayes += 1;
      // `const { …, logout } = useSession()` : la déstructuration est la seule
      // façon d'obtenir la fonction, et elle se reconnaît à son accolade.
      if (/\{[^}]*\blogout\b[^}]*\}\s*=\s*useSession\(\)/.test(code)) {
        fautifs.push(chemin);
      }
    }

    expect(balayes).toBeGreaterThan(50);
    expect(fautifs).toEqual([]);
  });

  it("une seule main efface la base locale", () => {
    const autorises = [
      "session/deconnexion.tsx",
      "session/provider.tsx",
      // ⚠ LA REMISE À ZÉRO D'UN ESSAI (T8), et elle est nommée pour deux
      // raisons. D'abord le serveur a DÉJÀ effacé quand on arrive là : la
      // purge locale ne décide de rien, elle suit. Ensuite l'ordre compte -
      // purger d'abord laisserait un terminal vide face à un serveur plein, et
      // le prochain tirage ramènerait tout, si bien que le marchand croirait
      // la remise à zéro sans effet.
      "features/parametres/remise-a-zero.tsx",
    ];
    const fautifs: string[] = [];
    let balayes = 0;

    for (const f of fichiers(RACINE)) {
      const chemin = relative(RACINE, f);
      // Le module qui la DÉFINIT n'est pas un appelant.
      if (chemin.endsWith("db/purge.ts")) continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      balayes += 1;
      if (!/\bpurgerBaseLocale\b/.test(code)) continue;
      if (!autorises.some((a) => chemin.endsWith(a))) fautifs.push(chemin);
    }

    expect(balayes).toBeGreaterThan(50);
    expect(fautifs).toEqual([]);
  });

  /**
   * ⚠ LE VERDICT SUR LA BASE DOIT ÊTRE INÉVITABLE, PAS SEULEMENT HABITUEL.
   *
   * `enrollDevice` écrit l'instantané de session. Appelée en dehors du
   * fournisseur, elle le pose sans que `appliquerVerdictBase` ait rien dit : au
   * démarrage suivant, cet instantané se fait adopter par les données du compte
   * précédent, et les deux établissements fusionnent. Rien ne lève, rien ne
   * s'affiche - le catalogue du nouveau compte ne descend simplement jamais.
   *
   * `app/(auth)/inscription/etablissement.tsx` l'appelait ainsi, et c'est
   * pourquoi ce garde-fou existe plutôt qu'un commentaire.
   */
  it("`enrollDevice` n'est appelée que par le fournisseur de session", () => {
    const autorises = ["session/provider.tsx", "session/session.ts"];
    const fautifs: string[] = [];
    let balayes = 0;

    for (const f of fichiers(RACINE)) {
      const chemin = relative(RACINE, f);
      const code = sansCommentaires(readFileSync(f, "utf8"));
      balayes += 1;
      if (!/\benrollDevice\b/.test(code)) continue;
      if (!autorises.some((a) => chemin.endsWith(a))) fautifs.push(chemin);
    }

    expect(balayes).toBeGreaterThan(50);
    expect(fautifs).toEqual([]);
  });

  /**
   * ⚠ LA SESSION D'ABORD, LA BASE ENSUITE.
   *
   * Purger sous un comptoir monté réveille une cinquantaine de `useLecture` au
   * commit ; ils avalent leurs erreurs, donc les écrans ne plantent pas, ils se
   * VIDENT sous les yeux du marchand. Et la dissymétrie des pannes tranche :
   * tué entre les deux, on rouvre `anonymous` sur une base périmée que le filet
   * d'entrée rattrape ; dans l'ordre inverse, on rouvrirait `ready` sur une base
   * VIDE, sans rien pour le signaler.
   */
  it("le nettoyage abandonne la session AVANT de vider la base", () => {
    const code = sansCommentaires(
      readFileSync(join(RACINE, "session/deconnexion.tsx"), "utf8")
    );
    const session = code.indexOf("await logout()");
    const purge = code.indexOf("purgerBaseLocale()");
    expect(session).toBeGreaterThan(-1);
    expect(purge).toBeGreaterThan(-1);
    expect(session).toBeLessThan(purge);
  });
});

/**
 * Les noms de tables se DÉRIVENT du schéma, jamais recopiés.
 *
 * `db/schema/pulled.ts` est ENGENDRÉ par `pnpm db:pull-schema` depuis le
 * manifeste du serveur. Une liste tenue à la main dériverait à la prochaine
 * régénération, en silence, et une table oubliée par une purge referait
 * exactement le défaut que la purge existe pour corriger.
 */
describe("aucun nom de table écrit à la main", () => {
  it("hors du schéma, `src/db/` ne cite aucune table tirée", () => {
    // `db/tables` est PUR : il lit les modules de schéma, qui ne déclarent que
    // des tables. `db/client`, lui, ouvre SQLite au chargement ; il n'entre pas
    // dans ce fichier, et c'est ce qui permet de l'importer en tête.
    const noms = tablesTirees();
    expect(noms.length).toBeGreaterThan(30);

    const fautifs: string[] = [];
    let balayes = 0;
    for (const f of fichiers(join(RACINE, "db"))) {
      const chemin = relative(RACINE, f);
      if (chemin.includes("db/schema/")) continue;
      balayes += 1;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      for (const n of noms) {
        if (new RegExp(`["'\`]${n}["'\`]`).test(code)) fautifs.push(`${chemin} : ${n}`);
      }
    }

    expect(balayes).toBeGreaterThan(2);
    expect(fautifs).toEqual([]);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE PLAFOND D'ENCAISSEMENT RECOIT UNE CONVERSION BRUTE, JAMAIS ARRONDIE. │
 * │                                                                          │
 * │ `montantExigible` cherche le plus petit montant qui SOLDE la facture     │
 * │ dans la devise encaissee. Lui passer `convertMoney` detruit l'information│
 * │ dont il a besoin : 26 681 FC / 2300 vaut 11,60043..., et `convertMoney`  │
 * │ rend deja 11,60. Plafonner 11,60 rend 11,60, et le bouton « Encaisser »  │
 * │ se referme sur une vente qu'aucun montant en dollars ne peut solder.     │
 * │                                                                          │
 * │ Les deux fonctions ont la MEME signature : TypeScript ne voit rien, et   │
 * │ le defaut ne se decouvre qu'au comptoir, face a un client qui attend.    │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("le recalage du montant recu", () => {
  it("ne cable jamais une conversion ARRONDISSANTE sur `convertirBrut`", () => {
    const fautifs: string[] = [];
    let balayes = 0;

    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!/\bconvertirBrut\s*:/.test(code)) continue;
      balayes += 1;
      for (const m of code.matchAll(/\bconvertirBrut\s*:\s*([A-Za-z_$][\w$.]*)/g)) {
        if (/convertMoney$|convMoney$/.test(m[1])) {
          fautifs.push(`${relative(RACINE, f)} : ${m[1]}`);
        }
      }
    }

    // Un balayage qui ne balaie rien passe au vert et ne prouve rien.
    expect(balayes).toBeGreaterThan(0);
    expect(fautifs).toEqual([]);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LA PRÉSENTATION A DEUX SORTIES, ET UNE SEULE RANGE LE DRAPEAU.          │
 * │                                                                          │
 * │ « Passer » et « Commencer » mènent tous deux à la connexion. Si l'un des │
 * │ deux y naviguait sans écrire `accueil.vu`, la présentation reviendrait à │
 * │ CHAQUE lancement - et rien ne le signalerait : l'écran s'affiche         │
 * │ correctement, il est simplement de trop. Le défaut ne se voit qu'en      │
 * │ relançant l'application, ce qu'on ne fait pas en développement, où le    │
 * │ rechargement à chaud garde l'état.                                       │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("la présentation ne se montre qu'une fois", () => {
  const ECRAN = join(RACINE, "app/(auth)/bienvenue.tsx");

  /** Le corps d'une fonction, accolades équilibrées à partir de `marque`. */
  function corpsApres(code: string, marque: string): string {
    const debut = code.indexOf(marque);
    if (debut < 0) return "";
    let i = code.indexOf("{", debut + marque.length);
    if (i < 0) return "";
    let profondeur = 0;
    const ouverture = i;
    for (; i < code.length; i++) {
      if (code[i] === "{") profondeur += 1;
      else if (code[i] === "}") {
        profondeur -= 1;
        if (profondeur === 0) return code.slice(ouverture, i + 1);
      }
    }
    return "";
  }

  const NAV_CONNEXION = /router\.(?:push|replace)\(\s*["'`][^"'`]*\(auth\)\/login/g;

  it("le balayage MORD, et l'écran qu'il vise existe", () => {
    // Un balayage qui ne trouve rien passe au vert et ne prouve rien : ce
    // dépôt s'est déjà fait prendre trois fois.
    expect(existsSync(ECRAN)).toBe(true);
    expect(
      'router.replace("/(auth)/login");'.match(NAV_CONNEXION)
    ).toHaveLength(1);
    expect(corpsApres("const f = () => { a; };", "const f =")).toBe("{ a; }");
  });

  it("un seul chemin mène à la connexion, et il range le drapeau", () => {
    const code = sansCommentaires(readFileSync(ECRAN, "utf8"));

    // Deux navigations, c'est deux sorties à tenir en phase : la seconde
    // oubliera le drapeau, et ce sera celle que le marchand empruntera.
    expect(code.match(NAV_CONNEXION) ?? []).toHaveLength(1);

    const terminer = corpsApres(code, "const terminer =");
    expect(terminer).not.toBe("");
    expect(terminer).toMatch(/marquerAccueilVu\(\)/);
    expect(terminer.match(NAV_CONNEXION) ?? []).toHaveLength(1);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ L'ÉCRAN DE DÉMARRAGE PROLONGE LE SPLASH, IL NE LUI SUCCÈDE PAS.         │
 * │                                                                          │
 * │ Le splash natif se dimensionne par `imageWidth` dans `app.config.ts`,    │
 * │ que l'écran de démarrage recopie. Les laisser diverger rend un saut de   │
 * │ taille au moment précis où le splash se lève : l'œil le voit sans        │
 * │ pouvoir le nommer, et aucun type ne relie les deux fichiers.             │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("le raccord du splash", () => {
  const CONFIG = resolve(RACINE, "../app.config.ts");
  const DEMARRAGE = join(RACINE, "app/index.tsx");

  it("l'écran de démarrage rend le logo à la largeur du splash", () => {
    const splash = /imageWidth:\s*(\d+)/.exec(readFileSync(CONFIG, "utf8"));
    const ecran = /LARGEUR_DU_SPLASH\s*=\s*(\d+)/.exec(readFileSync(DEMARRAGE, "utf8"));
    // Sans ces deux assertions, un renommage ferait passer le test en
    // comparant `null` à `null`.
    expect(splash).not.toBeNull();
    expect(ecran).not.toBeNull();
    expect(ecran![1]).toBe(splash![1]);
  });

  it("les deux montrent le MÊME dessin", () => {
    // `logo.png` est un carré dont plus de la moitié est transparente :
    // l'employer d'un côté et l'encre recadrée de l'autre donnerait deux
    // tailles pour un même nombre.
    expect(readFileSync(CONFIG, "utf8")).toMatch(/images\/logo-trim\.png/);
  });

  it("l'écran de démarrage ne suit pas le thème", () => {
    // ⚠ `bg-splash` et non `bg-background`. Le fond du splash est clair dans
    // les DEUX thèmes, parce que le bleu du logo tombe à 1,6:1 sur `#0f0f11` :
    // suivre le thème rendrait un logo amputé en soirée, et ferait deux
    // ruptures au lieu d'une.
    expect(sansCommentaires(readFileSync(DEMARRAGE, "utf8"))).toMatch(/\bbg-splash\b/);
  });

  /**
   * ⚠ LE FOND DERRIÈRE LE LOGO EST TOUJOURS CELUI DE LA PAGE.
   *
   * `Logo` posait une plaque `bg-splash` - blanche dans les deux thèmes -
   * pour sauver sa lisibilité de nuit. Elle dessinait un carré blanc sur le
   * `#f3f4f6` de la page en thème clair et sur le `#0f0f11` en sombre : deux
   * couleurs qui ne sont celles d'aucune des deux pages.
   *
   * Le problème qu'elle réglait reste vrai et mesuré (bleu à 1,61:1, contour
   * noir à 1,01:1 sur `#0f0f11`), et la sortie est dans `ui/logo.tsx` : le
   * dessin ne se pose que sur un fond CLAIR, et le thème sombre reçoit le
   * mot-symbole en typographie. Ni plaque rapportée, ni logo amputé.
   *
   * ⚠ Ce test remplace un garde-fou qui exigeait l'inverse. Le laisser en
   * place l'aurait fait passer À VIDE : `plaque={false}` ayant disparu, sa
   * liste de fautifs restait vide sans plus rien démontrer.
   */
  it("aucune plaque d'une autre couleur ne se glisse sous le logo", () => {
    const fautifs: string[] = [];
    let balayes = 0;
    for (const f of fichiers(RACINE)) {
      const chemin = relative(RACINE, f);
      if (chemin.endsWith("ui/logo.tsx")) continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!/<Logo\b/.test(code)) continue;
      balayes += 1;
      // La prop a disparu : la revoir signerait le retour de la plaque.
      if (/\bplaque\b/.test(code)) fautifs.push(`${chemin} : prop \`plaque\``);
      // `fondClair` dit « cet écran est clair quel que soit le thème ». Le
      // seul dans ce cas est le démarrage, dont le fond EST `bg-splash`.
      if (/\bfondClair\b/.test(code) && !chemin.endsWith("app/index.tsx")) {
        fautifs.push(`${chemin} : \`fondClair\` hors de l'écran de démarrage`);
      }
      // Un `bg-splash` ailleurs que sur le fond du démarrage serait
      // précisément la plaque, sous un autre nom.
      if (/\bbg-splash\b/.test(code) && !chemin.endsWith("app/index.tsx")) {
        fautifs.push(`${chemin} : \`bg-splash\` employé comme plaque`);
      }
    }
    // Un balayage qui ne balaie rien passe au vert et ne prouve rien.
    expect(balayes).toBeGreaterThan(1);
    expect(fautifs).toEqual([]);
  });

  it("le jeton `splash` vaut la même chose dans les deux thèmes", () => {
    // C'est tout son intérêt : un jeton qui suivrait le thème ne servirait à
    // rien ici, et `bg-white` est interdit par le garde-fou des couleurs.
    expect(PALETTES.light.splash).toBe(PALETTES.dark.splash);
  });
});

describe("la zone sûre du bas a un propriétaire, et un seul", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ `edges={[]}` EST JUSTE DANS UN ONGLET ET FAUX PARTOUT AILLEURS.         │
   * │                                                                          │
   * │ Un écran d'ONGLET vit dans une scène que le navigateur dimensionne       │
   * │ AU-DESSUS de sa barre, et cette barre porte déjà `insets.bottom`         │
   * │ (`BottomTabBar`, l. 252). Un `Screen` qui y ajouterait sa propre marge    │
   * │ compterait la zone sûre deux fois : une bande vide au-dessus de la       │
   * │ barre.                                                                   │
   * │                                                                          │
   * │ Un écran de PILE n'a rien sous lui. `edges={[]}` y retire la SEULE       │
   * │ marge qui tienne son contenu au-dessus de la barre gestuelle, et sa      │
   * │ dernière ligne - le bouton « Enregistrer » de tous les formulaires -     │
   * │ devient inatteignable. C'est la classe de défaut rapportée par un        │
   * │ marchand, et elle ne se voit pas sur un émulateur à boutons logiciels.   │
   * │                                                                          │
   * │ Les deux erreurs sont SILENCIEUSES : l'écran s'affiche dans les deux     │
   * │ cas. D'où ce balayage.                                                   │
   * └──────────────────────────────────────────────────────────────────────────┘
   */
  const ECRANS = join(RACINE, "app");

  /**
   * Les balises `<Screen …>` d'un fichier, une chaîne par balise.
   *
   * ⚠ ON NE PEUT PAS S'ARRÊTER AU PREMIER `>`. Un prop porte souvent une
   * fonction fléchée (`onPress={() => …}`) ou une comparaison, donc un `>`
   * qui n'est pas la fin de la balise. On suit la profondeur des accolades,
   * sinon le balayage coupe la balise en deux et ne voit plus `edges`.
   */
  function balisesScreen(code: string): string[] {
    const sortie: string[] = [];
    for (let i = code.indexOf("<Screen"); i !== -1; i = code.indexOf("<Screen", i + 1)) {
      // `<ScreenAutreChose` n'est pas notre composant.
      if (/[A-Za-z0-9]/.test(code[i + 7] ?? "")) continue;
      let profondeur = 0;
      for (let j = i; j < code.length; j++) {
        const c = code[j];
        if (c === "{") profondeur++;
        else if (c === "}") profondeur--;
        else if (c === ">" && profondeur === 0) {
          sortie.push(code.slice(i, j + 1));
          break;
        }
      }
    }
    return sortie;
  }

  const SANS_ZONE_SURE = /\bedges=\{\[\]\}/;

  it("le balayage trouve bien des `Screen` des deux côtés", () => {
    // Un balayage qui ne balaie rien passe au vert et ne prouve rien : ce
    // dépôt l'a déjà payé trois fois.
    let onglets = 0;
    let piles = 0;
    for (const f of fichiersEcrans()) {
      const n = balisesScreen(readFileSync(f, "utf8")).length;
      if (relative(ECRANS, f).includes("(tabs)")) onglets += n;
      else piles += n;
    }
    expect(onglets).toBeGreaterThan(5);
    expect(piles).toBeGreaterThan(20);
  });

  it("tout écran d'onglet renonce à la zone sûre, que la barre porte déjà", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(ECRANS)) {
      const rel = relative(RACINE, f);
      if (!rel.includes("(tabs)")) continue;
      for (const b of balisesScreen(readFileSync(f, "utf8"))) {
        if (!SANS_ZONE_SURE.test(b)) fautifs.push(`${rel} : il manque edges={[]}`);
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("aucun écran de pile ne renonce à sa zone sûre", () => {
    // Les corps de fiche en font partie : posés à côté d'un onglet, ils
    // reçoivent les bords de l'hôte par le volet, jamais par `edges={[]}`.
    const fautifs: string[] = [];
    for (const f of fichiersEcrans()) {
      const rel = relative(RACINE, f);
      if (rel.includes("(tabs)")) continue;
      for (const b of balisesScreen(readFileSync(f, "utf8"))) {
        if (SANS_ZONE_SURE.test(b)) {
          fautifs.push(`${rel} : edges={[]} hors d'un onglet, le bas passe sous la barre gestuelle`);
        }
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("le balayage VOIT `edges` malgré une fonction fléchée dans la balise", () => {
    // Le piège : `=>` contient un `>`. En s'arrêtant au premier, la balise
    // serait coupée avant `edges` et le garde-fou deviendrait aveugle.
    const avecFleche = '<Screen onRefresh={() => void f()} edges={[]} padded={false}>';
    expect(balisesScreen(avecFleche)).toHaveLength(1);
    expect(SANS_ZONE_SURE.test(balisesScreen(avecFleche)[0])).toBe(true);
    expect(SANS_ZONE_SURE.test('<Screen scroll padded={false}>')).toBe(false);
  });
});

/**
 * L'abonnement se règle DANS l'application.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LA DOCTRINE QUI JUSTIFIAIT LE NAVIGATEUR DÉCRIVAIT UN MÉCANISME QUI     │
 * │ N'EXISTE PAS.                                                            │
 * │                                                                          │
 * │ Elle affirmait que « le tunnel Moko est une page web hébergée », donc    │
 * │ qu'il fallait sortir vers le navigateur du système sous peine du motif   │
 * │ de refus 4.2 de l'App Store. Vérification faite, le checkout du          │
 * │ back-office est un formulaire REST suivi d'une confirmation USSD : il    │
 * │ n'y a aucune page à embarquer, donc aucun motif 4.2.                     │
 * │                                                                          │
 * │ Sortir coûtait cher : le marchand quittait l'application, devait s'y     │
 * │ reconnecter, et ne pouvait rien régler du tout si `EXPO_PUBLIC_WEB_URL`  │
 * │ manquait sur sa version - c'est-à-dire précisément quand sa caisse       │
 * │ venait de se bloquer.                                                    │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("le paiement de l'abonnement ne sort pas de l'application", () => {
  const OUVERTURE_NAVIGATEUR = /openBrowserAsync|openAuthSessionAsync|Linking\.openURL/;

  it("le balayage voit bien les écrans d'abonnement", () => {
    // Un balayage qui ne balaie rien passe au vert sans rien démontrer.
    const vus = fichiers(RACINE).filter((f) => /abonnement|paiement/.test(f));
    expect(vus.length).toBeGreaterThan(2);
  });

  it("aucun écran d'abonnement n'ouvre un navigateur pour payer", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      if (!/abonnement|paiement/.test(f)) continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      const m = code.match(OUVERTURE_NAVIGATEUR);
      if (m) fautifs.push(`${relative(RACINE, f)} : ${m[0]}`);
    }
    expect(fautifs).toEqual([]);
  });
});

/**
 * Le périmètre APPLIQUÉ borne les données, jamais le choix brut.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ `applique` N'EST PAS `choix`, ET C'EST TOUT CE QUI TIENT LA RÈGLE.      │
 * │                                                                          │
 * │ `offreDePerimetre` rend deux choses : ce que l'écran PROPOSE, et ce      │
 * │ qu'il APPLIQUE. Pour un caissier, le second est imposé - lui-même, dans  │
 * │ son dépôt - quel que soit le premier. Un écran qui passerait son état    │
 * │ brut à une lecture rouvrirait donc la porte, en silence : rien ne lève,  │
 * │ la liste s'affiche simplement plus large qu'elle ne devrait.             │
 * │                                                                          │
 * │ Ce n'est pas théorique. Le tirage descend à un caissier les ventes de    │
 * │ ses collègues du même dépôt (`_scope_to_warehouses` borne par entrepôt   │
 * │ mais PAS par auteur) : les données sont là, sur le terminal, et seul ce  │
 * │ filtre les retient.                                                      │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("le périmètre appliqué est la seule borne", () => {
  const APPELLE = /\busePerimetre\s*\(/;
  //: `use-perimetre.ts` DÉFINIT le hook : il est le seul à avoir le droit de
  //: lire les entrepôts bruts et de rendre l'offre. Exception NOMMÉE, comme
  //: `session/provider.tsx` l'est pour `logout`.
  const DEFINIT = "features/perimetre/use-perimetre.ts";

  it("le balayage voit bien les écrans à périmètre", () => {
    // Un balayage qui ne balaie rien passe au vert sans rien démontrer : ce
    // dépôt s'est fait prendre quatre fois.
    const vus = fichiers(RACINE).filter((f) =>
      APPELLE.test(sansCommentaires(readFileSync(f, "utf8")))
    );
    expect(vus.length).toBeGreaterThan(5);
  });

  it("tout écran qui demande un périmètre en lit l'APPLIQUÉ", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!APPELLE.test(code)) continue;
      if (relative(RACINE, f) === DEFINIT) continue;
      // `perimetre.applique` ou la variable `applique` qu'on en tire : les
      // deux formes sont légitimes, ne pas lire l'appliqué du tout ne l'est
      // pas.
      if (!/\.applique\b/.test(code)) fautifs.push(relative(RACINE, f));
    }
    expect(fautifs).toEqual([]);
  });

  it("un écran à feuille de périmètre ne montre pas son bouton quand rien n'est proposé", () => {
    //: Décision du 2026-11-15 : sans « Consulter tous les entrepôts » ni
    //: « Voir tout dans son entrepôt », le marchand n'a rien à choisir, et un
    //: bouton qui ouvre une feuille vide se lirait comme une panne. La règle
    //: est dans `afficheFiltresDePerimetre` ; chaque écran doit la lire.
    const balayes: string[] = [];
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!/<FeuilleFiltresPerimetre\b/.test(code)) continue;
      balayes.push(relative(RACINE, f));
      if (!/\bafficheFiltresDePerimetre\s*\(/.test(code)) fautifs.push(relative(RACINE, f));
    }
    // Un balayage qui ne balaie rien passe au vert et ne prouve rien.
    expect(balayes.length).toBeGreaterThanOrEqual(8);
    expect(fautifs).toEqual([]);
  });

  it("un écran qui exporte TRANSMET son périmètre au document", () => {
    //: ┌──────────────────────────────────────────────────────────────────┐
    //: │ LE GARDE-FOU D'À CÔTÉ VÉRIFIE LA LECTURE, PAS LA TRANSMISSION.   │
    //: │                                                                  │
    //: │ C'est par là que l'historique des ventes est passé au vert : il   │
    //: │ lisait bien `applique` pour sa liste, et n'envoyait ni            │
    //: │ `warehouse` ni `user` à `/sales/export/`. Le fichier couvrait     │
    //: │ donc tous les dépôts sous un en-tête qui annonçait l'inverse -    │
    //: │ l'invariant que tous les exports de ce dépôt ont dû corriger.     │
    //: └──────────────────────────────────────────────────────────────────┘
    const EXPORTE = /\btelechargerDocument\s*\(/;
    //: Les trois formes légitimes, toutes en usage : le helper commun,
    //: l'étalement dans un constructeur de paramètres qui le porte déjà, ou
    //: la clé `warehouse` posée à la main depuis l'appliqué.
    const TRANSMET =
      /parametresDePerimetre|\.{3}\s*applique\b|warehouse:\s*applique\./;

    const exportateurs: string[] = [];
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!APPELLE.test(code) || !EXPORTE.test(code)) continue;
      exportateurs.push(relative(RACINE, f));
      if (!TRANSMET.test(code)) fautifs.push(relative(RACINE, f));
    }
    //: Un balayage qui ne balaie rien passe au vert sans rien démontrer.
    expect(exportateurs.length).toBeGreaterThan(3);
    expect(fautifs).toEqual([]);
  });

  it("aucun écran ne fabrique sa propre liste d'entrepôts pour un filtre", () => {
    // `entrepots()` rend TOUS les dépôts descendus sur ce terminal, sans
    // égard au rôle : le tirage ne borne pas `warehouses`. S'en servir pour
    // peupler un filtre proposerait à un magasinier des dépôts que le serveur
    // lui refusera ensuite. Les écrans de SAISIE, eux, ont leur propre règle
    // (les entrepôts ACTIONNABLES de `useEntrepotsDuMembre`, voir plus bas).
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!APPELLE.test(code)) continue;
      if (relative(RACINE, f) === DEFINIT) continue;
      if (/\bentrepots\b\s*,\s*\{\s*tables/.test(code)) {
        fautifs.push(relative(RACINE, f));
      }
    }
    expect(fautifs).toEqual([]);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UNE SAISIE NE PROPOSE QUE LES ENTREPÔTS OÙ L'ON PEUT AGIR.              │
 * │                                                                          │
 * │ Sept feuilles de saisie proposaient `entrepotParDefaut(entrepots)` sur   │
 * │ TOUS les dépôts descendus : un gérant qui « consulte tous » se voyait    │
 * │ proposer celui d'un collègue, saisissait, et l'opération revenait        │
 * │ `consultation_seule`, en quarantaine, le lendemain. Un entrepôt          │
 * │ désactivé y restait proposé lui aussi.                                   │
 * │                                                                          │
 * │ La liste se lit à UN endroit (`useEntrepotsDuMembre`), qui la croise     │
 * │ avec la règle du noyau. Le défaut d'un écran se prend dans les           │
 * │ ACTIONNABLES, jamais dans la table.                                      │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("une saisie ne propose que les entrepôts actionnables", () => {
  //: Les seuls fichiers qui ont le droit de lire la table brute ou d'en tirer
  //: un défaut. Exceptions NOMMÉES : la définition, le hook, et la règle des
  //: dépenses, qui reçoit déjà les actionnables.
  const LIT_LA_TABLE = new Set([
    "data/stock.ts",
    "features/perimetre/use-entrepots.ts",
  ]);
  const TIRE_UN_DEFAUT = new Set([
    "data/entrepot-defaut.ts",
    "features/perimetre/use-entrepots.ts",
    "features/caisse/perimetre.ts",
  ]);
  const sources = fichiers(RACINE);

  it("le balayage MORD : il voit les feuilles de saisie", () => {
    const saisies = sources.filter((f) =>
      /\buseEntrepotsDuMembre\s*\(/.test(sansCommentaires(readFileSync(f, "utf8")))
    );
    //: Mouvement, appro de masse, ajustement, transfert, réquisition,
    //: inventaire, dépense, devis : au moins six.
    expect(saisies.length).toBeGreaterThanOrEqual(6);
  });

  it("aucun écran ne lit la table des entrepôts pour une saisie", () => {
    const fautifs: string[] = [];
    for (const f of sources) {
      const nom = relative(RACINE, f);
      if (LIT_LA_TABLE.has(nom)) continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (/\bentrepotsSansValorisation\b/.test(code)) fautifs.push(nom);
    }
    expect(fautifs).toEqual([]);
  });

  it("aucun écran ne tire un entrepôt par défaut de sa propre liste", () => {
    const fautifs: string[] = [];
    for (const f of sources) {
      const nom = relative(RACINE, f);
      if (TIRE_UN_DEFAUT.has(nom)) continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (/\bentrepotParDefaut\s*\(/.test(code)) fautifs.push(nom);
    }
    expect(fautifs).toEqual([]);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE COMPTOIR FERME L'ENCAISSEMENT PAR LA RÈGLE DU NOYAU, ET RIEN D'AUTRE.│
 * │                                                                          │
 * │ Trois retours en arrière que rien d'autre ne signalerait :               │
 * │                                                                          │
 * │ 1. un écran qui relit `allow_negative_stock` rouvrirait l'encaissement   │
 * │    sans borne sur un entrepôt « négatif autorisé » - la colonne reste au │
 * │    schéma tiré jusqu'à ce que le parc soit à jour (E10), et c'est        │
 * │    précisément ce qui la rend tentante ;                                 │
 * │ 2. un comptoir qui borne de nouveau son catalogue au périmètre du membre │
 * │    rendrait introuvable l'article du dépôt d'en face, donc impossible à  │
 * │    chiffrer sur une proforma (décision 4) ;                              │
 * │ 3. une phrase de verrou recopiée ferait dire au terminal autre chose que │
 * │    le comptoir web sur le même inventaire.                               │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("le comptoir suit la règle du noyau", () => {
  const sources = fichiers(RACINE);
  //: Le schéma ENGENDRÉ porte encore la colonne ; il ne la lit pas.
  const SCHEMA = "db/schema/pulled.ts";

  it("le balayage MORD : il voit le comptoir", () => {
    expect(sources.some((f) => relative(RACINE, f) === "features/pos/catalogue.ts")).toBe(true);
    expect(sources.filter((f) => relative(RACINE, f).startsWith("features/pos/")).length)
      .toBeGreaterThan(15);
  });

  it("le disponible du comptoir ne compte que les rayons SANS variante", () => {
    // Règle du pré-contrôle de `SaleCreateSerializer` : une ligne sans variante
    // se compare aux seules lignes de stock `variant_id IS NULL`. Chaque lecture
    // de `stocks` du catalogue (la caisse, puis « ailleurs ») doit la poser,
    // sinon le comptoir accepte ce que le serveur refuse, après impression.
    const code = sansCommentaires(
      readFileSync(join(RACINE, "features/pos/catalogue.ts"), "utf8")
    );
    const lectures = (code.match(/stocks\.warehouseId/g) ?? []).length;
    const bornes = (code.match(/isNull\(stocks\.variantId\)/g) ?? []).length;
    expect(lectures).toBeGreaterThanOrEqual(2);
    expect(bornes).toBeGreaterThanOrEqual(2);
  });

  it("aucun écran ne relit le découvert autorisé", () => {
    const fautifs: string[] = [];
    for (const f of sources) {
      const nom = relative(RACINE, f);
      if (nom === SCHEMA) continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (/\ballowNegativeStock\b|\ballow_negative_stock\b/.test(code)) fautifs.push(nom);
    }
    expect(fautifs).toEqual([]);
  });

  it("le comptoir ne borne pas son catalogue au périmètre du membre", () => {
    const fautifs: string[] = [];
    for (const f of sources) {
      const nom = relative(RACINE, f);
      if (!nom.startsWith("features/pos/") && !nom.startsWith("app/(app)/pos/")
          && nom !== "app/(app)/(tabs)/vendre.tsx") continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (/\bconditionCatalogue\b|\busePerimetreCatalogue\b|perimetre-catalogue/.test(code)) {
        fautifs.push(nom);
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("les phrases du verrou et du stock inconnu ne sont pas recopiées", () => {
    const fautifs: string[] = [];
    for (const f of sources) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (/bloqué par un inventaire en cours|Aucun stock enregistré pour/.test(code)) {
        fautifs.push(relative(RACINE, f));
      }
    }
    expect(fautifs).toEqual([]);
  });
});

describe("la règle de périmètre n'a qu'une seule écriture", () => {
  /**
   * Les trois motifs COMMUNS de verrou et leurs libellés vivent dans
   * `@vente-facile/core` depuis v0.7.6. Ils étaient recopiés ici ET dans
   * `hooks/use-perimeter.ts` du back-office, AU CARACTÈRE PRÈS et écrits
   * séparément : deux copies d'une règle de visibilité divergent sans qu'aucune
   * erreur ne le dise, et c'est un marchand qui s'en aperçoit, sur l'écran où
   * un champ reste fermé sans raison lisible.
   *
   * ⚠ Ce garde-fou ne protège QUE le terminal. Le back-office n'a aucun
   * lanceur de tests : de son côté, seul `tsc` retient la divergence, et il ne
   * voit pas une chaîne recopiée.
   */
  //: ⚠ LUS DANS LE PAQUET, JAMAIS RECOPIÉS ICI. Une liste tenue à la main dans
  //: ce test a déjà dérivé : elle cherchait « Demandez-en un au gérant » quand
  //: le noyau dit « au propriétaire » depuis v0.9.0, et un balayage qui cherche
  //: une phrase que personne n'écrit plus passe au vert sur toute recopie.
  const LIBELLES_COMMUNS = Object.values(LIBELLES_VERROU_PERIMETRE);

  const MODULE = "features/perimetre/filtre-perimetre.ts";
  const sources = fichiers(RACINE);

  it("le balayage MORD : il voit le module de périmètre", () => {
    expect(sources.length).toBeGreaterThan(300);
    expect(sources.some((f) => f.endsWith(MODULE))).toBe(true);
    // Les quatre motifs du noyau, dont `entrepot-inactif` : un paquet qui
    // n'en rendrait plus aucun ferait passer le balayage sur une liste vide.
    expect(LIBELLES_COMMUNS.length).toBeGreaterThanOrEqual(4);
  });

  it("aucun libellé de verrou commun n'est recopié dans l'application", () => {
    const fautifs: string[] = [];
    for (const fichier of sources) {
      const code = sansCommentaires(readFileSync(fichier, "utf8"));
      for (const libelle of LIBELLES_COMMUNS) {
        if (code.includes(libelle)) {
          fautifs.push(`${relative(RACINE, fichier)} : « ${libelle} »`);
        }
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("le verrou d'entrepôt se DÉLÈGUE au paquet, il ne se recalcule pas", () => {
    const code = readFileSync(join(RACINE, MODULE), "utf8");
    expect(code).toContain("verrouEntrepot(");
    expect(code).toContain("LIBELLES_VERROU_PERIMETRE[");
    // Un motif commun AFFECTÉ, c'est un second calcul qui repart.
    //
    // ⚠ La négation exclut `=`, `!`, `<` et `>` juste avant : sans elle, elle
    // mord sur le `=== "un-seul-entrepot"` de la ligne qui LIT le verrou pour
    // appliquer l'entrepôt unique, laquelle est parfaitement légitime. Un
    // garde-fou qui crie sur du code sain finit désactivé.
    expect(sansCommentaires(code)).not.toMatch(
      /(?<![=!<>])=\s*"(?:un-seul-entrepot|aucun-entrepot)"/
    );
  });
});

describe("la notification poussée ne s'invite pas, et ne se tait pas", () => {
  //: ⚠ TROIS RÈGLES QUE RIEN D'AUTRE NE RETIENT. Aucune ne lève : une invite
  //: posée au démarrage se refuse et ne se rouvre PLUS JAMAIS, et un canal
  //: Android absent rend la notification MUETTE - elle se pose dans le volet
  //: d'un terminal que personne ne regarde.

  //: ⚠ SANS COMMENTAIRES. Ce module EXPLIQUE `requestPermissionsAsync` dans sa
  //: docstring : lire le texte brut en compterait deux, et le balayage
  //: échouerait sur sa propre prose. C'est le piège déjà payé par
  //: `permissions.test.ts`, qui validait des codes cités en exemple.
  const jetonPush = () =>
    sansCommentaires(
      readFileSync(join(RACINE, "notifications/jeton-push.ts"), "utf8")
    );

  it("le balayage voit bien le module", () => {
    //: Un balayage qui ne balaie rien passe au vert. Ce dépôt l'a payé
    //: quatre fois.
    expect(jetonPush().length).toBeGreaterThan(500);
  });

  it("la permission ne se demande QUE depuis un geste", () => {
    //: `requestPermissionsAsync` n'a qu'UN appelant, `demanderPush`, et les
    //: écrans l'appellent depuis un `onPress`. Posée dans un effet de
    //: démarrage, l'invite arrive avant que le marchand ait compris ce que
    //: l'application fait : il refuse, et Android ne redemande plus.
    const appels = [...jetonPush().matchAll(/requestPermissionsAsync/g)];
    expect(appels).toHaveLength(1);

    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      if (f.endsWith("notifications/jeton-push.ts")) continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (/requestPermissionsAsync|requestPushPermission/.test(code)) {
        fautifs.push(relative(RACINE, f));
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("un refus DÉFINITIF se distingue d'un refus simple", () => {
    //: `canAskAgain` est la seule façon de le savoir, et la différence change
    //: ce qu'on propose : un bouton « Autoriser » sur un refus définitif
    //: ferait appuyer dans le vide, l'invite ne s'ouvrant plus.
    expect(jetonPush()).toContain("canAskAgain");
    expect(jetonPush()).toContain("refuse_definitivement");
  });

  it("le canal Android est préparé", () => {
    //: Sans canal, Android 8+ rend la notification SANS SON et sans
    //: vibration. Et son nom doit être celui que le serveur envoie dans
    //: `channelId`, sinon le son ne s'applique à rien.
    expect(jetonPush()).toContain("setNotificationChannelAsync");
    expect(jetonPush()).toContain('"alertes"');
  });

  it("le canal et l'invite sont ATTEIGNABLES depuis une route", () => {
    //: ┌──────────────────────────────────────────────────────────────────────┐
    //: │ LE DÉFAUT QUE LE GARDE-FOU D'À CÔTÉ LAISSAIT PASSER.                │
    //: │                                                                      │
    //: │ « La permission ne se demande QUE depuis un geste » ne vérifie que   │
    //: │ l'INVERSE : que rien hors du module n'appelle                        │
    //: │ `requestPermissionsAsync`. Il était donc VERT alors que              │
    //: │ `demanderPush` et `preparerCanal` n'avaient AUCUN appelant : la      │
    //: │ permission restait `undetermined`, `Device.push_token` n'était jamais │
    //: │ écrit, et tout le canal poussé livré par T13 était inerte.           │
    //: └──────────────────────────────────────────────────────────────────────┘
    //:
    //: ⚠ « A UN APPELANT » NE SUFFIT PAS, ET C'EST MESURÉ. La première
    //:   écriture de ce test cherchait un appel hors du module ; elle restait
    //:   VERTE quand on débranchait le hook, parce que l'appel survivait dans
    //:   le hook lui-même - devenu mort à son tour. Un module mort qui appelle
    //:   un module mort satisfait toute vérification à un seul niveau.
    //:
    //: On remonte donc la chaîne jusqu'à une ROUTE : `src/app/**` est le seul
    //: point d'entrée qu'expo-router monte, et tout le reste n'existe que si
    //: quelque chose l'y tire.
    const sources = fichiers(RACINE).map((f) => ({
      chemin: f,
      code: sansCommentaires(readFileSync(f, "utf8")),
    }));

    //: Ce que chaque fichier EXPORTE, et qui sert de nom d'arête.
    const exporte = new Map<string, string[]>();
    for (const { chemin, code } of sources) {
      const noms = [
        ...code.matchAll(
          /export\s+(?:async\s+)?(?:function|const|class)\s+([A-Za-z_$][\w$]*)/g
        ),
      ].map((m) => m[1]);
      exporte.set(chemin, noms);
    }

    //: Atteignable = tiré, directement ou non, par un fichier de `src/app/`.
    //: Un appel (`nom(`) ou une balise JSX (`<Nom`) compte ; un simple import
    //: ne compte PAS - il survit au retrait du corps qui s'en servait.
    const estRoute = (f: string) => relative(RACINE, f).startsWith("app/");
    const atteints = new Set(sources.filter((s) => estRoute(s.chemin)).map((s) => s.chemin));
    let encore = true;
    while (encore) {
      encore = false;
      for (const { chemin, code } of sources) {
        if (!atteints.has(chemin)) continue;
        for (const { chemin: cible } of sources) {
          if (atteints.has(cible)) continue;
          const tire = (exporte.get(cible) ?? []).some((nom) =>
            new RegExp(`(?:\\b${nom}\\s*\\(|<${nom}[\\s/>])`).test(code)
          );
          if (tire) {
            atteints.add(cible);
            encore = true;
          }
        }
      }
    }

    //: Le balayage voit-il bien quelque chose ? Un graphe vide passerait.
    expect(atteints.size).toBeGreaterThan(50);

    //: Et la fonction est-elle APPELÉE par un fichier atteint ?
    const atteinte = (nom: string) =>
      sources.some(
        ({ chemin, code }) =>
          atteints.has(chemin) &&
          !chemin.endsWith("notifications/jeton-push.ts") &&
          new RegExp(`\\b${nom}\\s*\\(`).test(code)
      );

    expect(atteinte("demanderPush")).toBe(true);
    expect(atteinte("preparerCanal")).toBe(true);
  });

  it("aucun identifiant de projet Expo écrit en dur", () => {
    //: Il vit dans `app.config.ts` ; recopié ici, il dériverait le jour où le
    //: projet est relié à un autre compte, et les envois partiraient vers un
    //: identifiant qui n'existe pas.
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      //: Un UUID nu à côté de `projectId` : c'est la forme qu'Expo délivre.
      if (/projectId[^\n]*["'][0-9a-f]{8}-[0-9a-f]{4}/.test(code)) {
        fautifs.push(relative(RACINE, f));
      }
    }
    expect(fautifs).toEqual([]);
  });
});

describe("aucun `as never` n'efface le contrôle d'un acte de journal", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ C'EST LE SEUL LIEN ENTRE UN ACTE DU CLIENT ET SON `@handler` SERVEUR.   │
   * │                                                                          │
   * │ `as never` est assignable à TOUT paramètre : le compilateur cesse de     │
   * │ vérifier que le `kind` composé est un `OperationKind` déclaré. Renommer  │
   * │ une entrée de `src/sync/outbox.ts` compile alors toujours, et met en     │
   * │ file un acte dont le serveur n'a aucun gestionnaire - que `_classify`    │
   * │ transforme en quarantaine découverte des jours plus tard.                │
   * │                                                                          │
   * │ ⚠ CE QUE LE CAST CACHAIT, ET CE QU'IL NE CACHAIT PAS. Il a d'abord été  │
   * │   écrit ici que le cast d'`expense.${decision}` dissimulait un          │
   * │   `ActeDepense` à QUATRE membres là où `transitionsPossibles` en rend    │
   * │   cinq. C'ÉTAIT FAUX : `git show HEAD:` montre l'union déjà complète,    │
   * │   `expense.cancel` compris. Le cast n'effaçait donc aucun écart réel -   │
   * │   il effaçait la GARANTIE qu'il n'y en aurait pas, et c'est précisément  │
   * │   ce que ce balayage rétablit. Le retrait du cast, lui, était juste.     │
   * │                                                                          │
   * │ Le cast est d'ailleurs INUTILE : un template literal sur une union de    │
   * │ littéraux distribue, donc `` `requisition.${t}` `` a déjà exactement le  │
   * │ type des membres valides.                                                │
   * └──────────────────────────────────────────────────────────────────────────┘
   */

  //: ⚠ LE BALAYAGE EST ÉTROIT, ET IL DOIT L'ÊTRE. `router.push(x as never)`
  //:   est l'idiome légitime des routes dynamiques d'expo-router, employé à
  //:   six endroits : un garde-fou qui crierait dessus finirait désactivé. On
  //:   ne vise donc que le premier argument composé d'un acte - la forme
  //:   `` `prefixe.${…}` as never ``.
  const MOTIF = /`[a-z_]+\.\$\{[^}]+\}`\s+as\s+never/g;

  it("le balayage voit bien des actes composés", () => {
    //: Un balayage qui ne balaie rien passe au vert. Ce dépôt l'a payé six
    //: fois, dont une dans ce même lot.
    let composes = 0;
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      composes += [...code.matchAll(/`[a-z_]+\.\$\{[^}]+\}`/g)].length;
    }
    expect(composes).toBeGreaterThanOrEqual(4);
  });

  it("aucun acte composé n'est casté en `never`", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      for (const m of code.matchAll(MOTIF)) {
        fautifs.push(`${relative(RACINE, f)} : ${m[0]}`);
      }
    }
    expect(fautifs).toEqual([]);
  });
});

describe("un filtre à choix unique offre toujours de le retirer", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ TOUT FILTRE QUI SE POSE DOIT POUVOIR SE DÉPOSER, ET DEPUIS SA LISTE.     │
   * │                                                                          │
   * │ Le mécanisme existait : `ListeChoix` prend un `libelleVide` et en fait   │
   * │ une première entrée « aucun choix ». Mais `DemandeChoix.libelleVide`     │
   * │ était DÉCLARÉ et transmis par AUCUN des huit panneaux, si bien que       │
   * │ « Tous les entrepôts » n'était qu'un texte indicatif sur le déclencheur  │
   * │ fermé : une fois une valeur choisie, la liste n'offrait plus aucun       │
   * │ retour. Le défaut ne lève rien - le filtre marche, il ne se défait pas.  │
   * │                                                                          │
   * │ Le motif était exact : toute puce avait son « Tous », toute feuille n'en │
   * │ avait pas. Et le web, lui, le faisait déjà (`emptyLabel`).               │
   * └──────────────────────────────────────────────────────────────────────────┘
   */

  //: Une PHRASE de portée, pas n'importe quel mot : « Tout l'historique » est
  //: une valeur d'énumération réelle et « Choisir un mois » est une consigne.
  //: Ni l'une ni l'autre ne décrit « aucun filtre », et ni l'une ni l'autre ne
  //: satisfait `Tous ` / `Toutes `. L'exclusion est donc par CONSTRUCTION, et
  //: c'est ce qui dispense ce garde-fou de toute liste d'exceptions.
  const PHRASE = /^Tou(?:s|tes) /;

  /**
   * Les feuilles qui posent un choix unique de filtre : une phrase « Tous … »
   * hissée, ou un défaut NOMMÉ venu de l'offre de périmètre (« Mes
   * entrepôts », « Moi uniquement » : décision du 2026-11-16).
   */
  function feuillesDeFiltres(): string[] {
    return fichiers(join(RACINE, "features")).filter((f) => {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      return (
        code.includes("setChoix({") &&
        (/=\s*"Tou(?:s|tes) /.test(code) || /=\s*offre\.libelleDefaut\w+;/.test(code))
      );
    });
  }

  it("le balayage voit bien les feuilles de filtres", () => {
    //: Ce dépôt s'est fait prendre au moins quatre fois par un balayage qui ne
    //: balayait rien et passait au vert. On compte AVANT d'affirmer.
    expect(feuillesDeFiltres().length).toBeGreaterThan(2);
  });

  it("toute phrase « Tous … » sert au déclencheur ET à la liste", () => {
    const fautifs: string[] = [];
    for (const f of feuillesDeFiltres()) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      //: La phrase est hissée en constante parce qu'elle sert deux fois : la
      //: ligne qu'on touche doit lire EXACTEMENT ce que lisait le déclencheur
      //: fermé, sinon on ne sait pas qu'on revient au point de départ.
      for (const m of code.matchAll(/const (\w+) = (?:"([^"]+)"|(offre\.libelleDefaut\w+));/g)) {
        const [, nom, valeur, defaut] = m;
        if (!defaut && !PHRASE.test(valeur)) continue;
        if (!new RegExp(`libelle=\\{[^}]*\\b${nom}\\b`).test(code)) {
          fautifs.push(`${relative(RACINE, f)} : ${nom} ne sert à aucun déclencheur`);
        }
        if (!new RegExp(`libelleVide:\\s*${nom}\\b`).test(code)) {
          fautifs.push(`${relative(RACINE, f)} : ${nom} n'est l'entrée « aucun choix » d'aucune liste`);
        }
      }
      //: Et la forme non hissée, celle d'un filtre ajouté demain sans relire ceci.
      const brut = code.match(/libelle=\{[^}]*\?\?\s*"(Tou(?:s|tes) [^"]+)"/);
      if (brut) {
        fautifs.push(`${relative(RACINE, f)} : « ${brut[1] } » est écrite en clair, donc une seule fois`);
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("les panneaux transmettent libelleVide à leur liste", () => {
    //: `messageVide` seul, c'est le panneau qui sait dire pourquoi une liste est
    //: vide mais pas comment la vider. Les deux props voyagent ensemble.
    const porteurs: string[] = [];
    const fautifs: string[] = [];
    for (const f of fichiers(join(RACINE, "features"))) {
      const code = readFileSync(f, "utf8");
      if (!code.includes("messageVide={choix.messageVide}")) continue;
      porteurs.push(relative(RACINE, f));
      const attendus = code.split("messageVide={choix.messageVide}").length - 1;
      const rendus = code.split("libelleVide={choix.libelleVide}").length - 1;
      if (rendus !== attendus) {
        fautifs.push(`${relative(RACINE, f)} : ${rendus}/${attendus} liste(s) transmettent libelleVide`);
      }
    }
    expect(porteurs.length).toBeGreaterThan(5);
    expect(fautifs).toEqual([]);
  });

  it("une puce de filtre posé porte sa croix de retrait", () => {
    //: `Chip.onRetirer` était documenté « puce de filtre actif » et n'avait
    //: AUCUN appelant : la puce de résumé était indiscernable des puces de
    //: sélection posées dans la même rangée, et rien ne disait laquelle se
    //: retire. Un prop documenté sans appelant est une promesse écrite que
    //: personne ne tient.
    const fautifs: string[] = [];
    let puces = 0;
    for (const f of fichiersEcrans()) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!/sansLeFiltre\w*\(/.test(code)) continue;
      puces += 1;
      if (!code.includes("onRetirer=")) {
        fautifs.push(`${relative(RACINE, f)} : puce de filtre posé sans croix de retrait`);
      }
    }
    expect(puces).toBeGreaterThan(5);
    expect(fautifs).toEqual([]);
  });

  it("le balayage MORD", () => {
    expect(PHRASE.test("Tous les entrepôts")).toBe(true);
    expect(PHRASE.test("Toutes les devises")).toBe(true);
    //: Les deux formes légitimes que ce garde-fou ne doit JAMAIS réclamer.
    expect(PHRASE.test("Tout l'historique")).toBe(false);
    expect(PHRASE.test("Choisir un mois")).toBe(false);
  });
});

describe("la porte de mise à jour", () => {
  const SOURCES = fichiers(RACINE);

  it("le balayage MORD", () => {
    expect(SOURCES.length).toBeGreaterThan(300);
    expect(existsSync(join(RACINE, "features/mise-a-jour/magasin.ts"))).toBe(true);
    expect(existsSync(join(RACINE, "features/mise-a-jour/version-installee.ts"))).toBe(true);
  });

  it("aucune adresse de magasin n'est fabriquée dans l'application", () => {
    //: L'URL vient du SERVEUR, résolue par plateforme, et ce n'est pas un
    //: raffinement : les APK de préproduction portent un identifiant natif
    //: suffixé (`app.config.ts`), dont la fiche de magasin n'existe pas. Un
    //: client qui la fabriquerait depuis `Application.applicationId` enverrait
    //: ces terminaux vers une page vide. Et un terminal de comptoir sans Play
    //: Store doit pouvoir recevoir l'adresse d'un revendeur ou d'un APK direct,
    //: changée sans publier de version.
    const MOTIFS = [
      /market:\/\//,
      /play\.google\.com/,
      /apps\.apple\.com/,
      /itms-apps:/,
      /\bapplicationId\b/,
    ];
    const fautifs: string[] = [];
    for (const f of SOURCES) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      for (const motif of MOTIFS) {
        if (motif.test(code)) {
          fautifs.push(`${relative(RACINE, f)} : ${motif.source}`);
        }
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("`canOpenURL` n'est employé nulle part", () => {
    //: MESURÉ sur le manifeste engendré : il ne déclare `<queries>` que pour
    //: `https`, donc depuis Android 11 `canOpenURL("market://…")` rend FAUX même
    //: sur un terminal qui a le Play Store. Le bouton disparaîtrait sur
    //: exactement les appareils capables de mettre à jour. Déclarer le schéma
    //: demanderait un greffon de manifeste et un binaire neuf, c'est-à-dire le
    //: cycle même que cette porte cherche à forcer.
    const fautifs = SOURCES.filter((f) =>
      /canOpenURL/.test(sansCommentaires(readFileSync(f, "utf8"))),
    ).map((f) => relative(RACINE, f));
    expect(fautifs).toEqual([]);
  });

  it("la version installée n'a qu'UN lecteur", () => {
    //: Deux lecteurs, c'est deux réponses possibles, et celui qu'on oublierait
    //: perdrait la règle qui compte : « illisible ⇒ on n'exige rien ». Un
    //: terminal ne doit jamais se bloquer sur un défaut d'instrument.
    const AUTORISE = "features/mise-a-jour/version-installee.ts";
    const lecteurs = SOURCES.filter((f) =>
      /nativeApplicationVersion|nativeBuildVersion/.test(
        sansCommentaires(readFileSync(f, "utf8")),
      ),
    ).map((f) => relative(RACINE, f));
    expect(lecteurs).toEqual([AUTORISE]);
  });

  it("`Linking.openURL` a une liste d'appelants NOMMÉE", () => {
    //: Égalité et non inclusion : un appelant RETIRÉ doit faire tomber la règle
    //: aussi, sinon la liste cesse de désigner quoi que ce soit et se périme en
    //: silence.
    //: `appareil/imprimante.tsx` n'est PAS de la liste : il appelle
    //: `Linking.openSettings()`, qui n'ouvre aucune adresse. C'est ce
    //: garde-fou qui l'a établi, contre une liste écrite de mémoire.
    const ATTENDUS = [
      "data/telephone.ts",
      "features/mise-a-jour/magasin.ts",
    ];
    const appelants = SOURCES.filter((f) =>
      /Linking\.openURL\(/.test(sansCommentaires(readFileSync(f, "utf8"))),
    ).map((f) => relative(RACINE, f));
    expect(appelants.sort()).toEqual(ATTENDUS);
  });

  it("le voile de mise à jour garde TOUJOURS une sortie", () => {
    //: Assertion POSITIVE, et elle est nécessaire : la règle qui encadre
    //: `logout` n'attrape qu'une déstructuration depuis `useSession()`, elle ne
    //: verrait pas l'ABSENCE de sortie. Un mur sans issue sur un terminal qui ne
    //: peut atteindre aucun magasin est le seul défaut irréparable depuis le
    //: terminal lui-même.
    const code = sansCommentaires(
      readFileSync(join(RACINE, "features/mise-a-jour/voile.tsx"), "utf8"),
    );
    expect(code).toContain("useDeconnexion(");
    expect(code).not.toMatch(/\blogout\(/);
  });

  it("un voile plein écran prend ses marges système", () => {
    //: Il vit HORS de l'arbre de `Screen` : personne ne pose sa zone sûre à sa
    //: place, et son dernier bouton atterrirait sous la barre du système. C'est
    //: le raisonnement déjà écrit pour les modales, généralisé au cas qui lui
    //: échappe.
    const fautifs: string[] = [];
    let voiles = 0;
    for (const f of SOURCES) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!/absolute inset-0/.test(code) || !/\bz-50\b/.test(code)) continue;
      voiles += 1;
      if (!/useMargesSysteme\s*\(/.test(code)) {
        fautifs.push(`${relative(RACINE, f)} : voile plein écran sans marges système`);
      }
    }
    expect(voiles).toBeGreaterThanOrEqual(2);
    expect(fautifs).toEqual([]);
  });

  it("aucune GARDE de porte ne lit la base", () => {
    //: Une garde est montée sur CHAQUE terminal, y compris ceux dont la porte est
    //: ouverte - c'est-à-dire presque tous. Un `useLecture` posé là ouvre un
    //: abonnement permanent à `outbox_operations` et rejoue son agrégat à chaque
    //: vente, sur le chemin chaud du comptoir, pour un écran qu'on ne verra pas.
    //: Le décompte appartient au VOILE, qui ne monte que porte fermée.
    const gardes = SOURCES.filter((f) => /features\/[^/]+\/garde\.tsx$/.test(f));
    expect(gardes.length).toBeGreaterThanOrEqual(2);
    const fautifs = gardes
      .filter((f) => /useLecture\s*\(/.test(sansCommentaires(readFileSync(f, "utf8"))))
      .map((f) => relative(RACINE, f));
    expect(fautifs).toEqual([]);
  });

  it("un voile lit `useEnSouffrance`, jamais `countByState` en direct", () => {
    //: `lireEnSouffrance` joint les PHOTOS et refuse de rendre zéro sur une base
    //: illisible ; `countByState` ne fait ni l'un ni l'autre. Une photo en attente
    //: est la SEULE copie de son fichier, et les deux voiles conseillent des
    //: gestes qui la détruisent - l'APK posé à la main d'un côté, la déconnexion
    //: de l'autre. La carte affirmait « tout est parti » et le marchand suivait.
    //:
    //: ⚠ La règle ne peut PAS être « `countByState` n'a qu'un lecteur » :
    //: `appareil/synchronisation.tsx` et `features/sync/indicateur.tsx`
    //: l'emploient légitimement - ils montrent l'état du journal, ils ne décident
    //: pas de détruire.
    const voiles = SOURCES.filter((f) => /features\/[^/]+\/voile\.tsx$/.test(f));
    expect(voiles.length).toBeGreaterThanOrEqual(2);
    const fautifs: string[] = [];
    for (const f of voiles) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!/useEnSouffrance\s*\(/.test(code)) {
        fautifs.push(`${relative(RACINE, f)} : ne lit pas useEnSouffrance`);
      }
      if (/countByState/.test(code)) {
        fautifs.push(`${relative(RACINE, f)} : lit countByState en direct`);
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("la version d'`app.config.ts` est un semver à trois segments", () => {
    //: Le seuil se compare à CETTE chaîne. « 1.0 » ou « 1.0.0-rc1 » rendrait le
    //: réglage d'administration ambigu, et le défaut ne se verrait qu'au moment
    //: d'armer la porte - c'est-à-dire trop tard.
    const config = readFileSync(resolve(RACINE, "../app.config.ts"), "utf8");
    const trouve = /\bversion:\s*"([^"]+)"/.exec(config);
    expect(trouve).not.toBeNull();
    expect(trouve?.[1]).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("le versionCode est tenu localement, et la production vérifie qu'il monte", () => {
    //: EAS ne tient plus le compteur (`appVersionSource: "local"`) : c'est
    //: `VERSION_CODE` d'`app.config.ts`, monté à la main. Un oubli ne lève rien
    //: à la compilation, Play refuse à l'envoi. Ce test garde les trois pièces
    //: qui rendent l'oubli impossible : la source locale, l'absence
    //: d'`autoIncrement`, et la vérification AVANT `eas build`.
    const eas = JSON.parse(readFileSync(resolve(RACINE, "../eas.json"), "utf8"));
    expect(eas.cli.appVersionSource).toBe("local");
    expect(JSON.stringify(eas.build)).not.toMatch(/autoIncrement/);

    const config = readFileSync(resolve(RACINE, "../app.config.ts"), "utf8");
    expect(config).toMatch(/\bconst VERSION_CODE = [1-9]\d*;/);
    expect(config).toMatch(/\bversionCode: VERSION_CODE,/);
    expect(config).toMatch(/\bbuildNumber: String\(VERSION_CODE\),/);

    const scripts = JSON.parse(readFileSync(resolve(RACINE, "../package.json"), "utf8")).scripts;
    const production: string = scripts["eas:production"];
    expect(scripts["verifier:version"]).toBe("node scripts/verifier-version-code.mjs");
    expect(production.indexOf("pnpm verifier:version")).toBeGreaterThan(-1);
    expect(production.indexOf("pnpm verifier:version")).toBeLessThan(production.indexOf("eas build"));
  });
});

describe("la liste des devises n'a qu'une seule source", () => {
  /**
   * ⚠ L'ÉCRAN D'INSCRIPTION PORTAIT SA PROPRE LISTE, ET ELLE ÉTAIT FAUSSE.
   *
   * `DEVISES = [CDF, USD]` y était écrite en dur, justifiée en commentaire par
   * la limite du serveur, pendant que le sélecteur web en offrait vingt et une
   * depuis `@vente-facile/core`. Résultat : un marchand de Douala ne trouvait pas
   * le franc CFA sur son terminal, et celui qui le choisissait sur le web lisait
   * « « XAF » n'est pas un choix valide ».
   *
   * Une liste de devises recopiée ne lève rien quand elle dérive : elle offre
   * simplement moins - ou pire, plus - que ce que le serveur accepte, et c'est
   * un marchand qui s'en aperçoit au moment de créer sa boutique.
   */
  const ECRAN = "app/(auth)/inscription/etablissement.tsx";
  const sources = fichiers(RACINE);

  it("le balayage MORD : il voit l'écran d'inscription", () => {
    expect(sources.length).toBeGreaterThan(300);
    expect(sources.some((f) => f.endsWith(ECRAN))).toBe(true);
  });

  it("l'écran d'inscription tire ses devises du paquet partagé, par le pays", () => {
    // ⚠ HORS COMMENTAIRES, et c'est la mesure qui l'impose : un en-tête qui
    // NOMME la source pour l'expliquer laissait ce test vert alors qu'on venait
    // de remettre une liste écrite à la main juste en dessous.
    //
    // Depuis le 2026-11-29 le pays décide des devises proposées : l'écran passe
    // par `devisesDuPays`, qui lit la table du noyau (`getCountryByValue`,
    // `SUPPORTED_CURRENCIES`) sans en recopier aucune.
    const code = sansCommentaires(readFileSync(join(RACINE, ECRAN), "utf8"));
    expect(code).toContain("devisesDuPays");
    const regle = sansCommentaires(
      readFileSync(join(RACINE, "features/inscription/pays-et-devises.ts"), "utf8"),
    );
    expect(regle).toContain("SUPPORTED_CURRENCIES");
    expect(regle).toContain("getCountryByValue");
  });

  it("aucun écran ne fabrique une liste de codes de devise", () => {
    /**
     * DEUX codes ISO distincts ou plus, en littéraux de chaîne dans un même
     * fichier, sont une liste recopiée.
     *
     * ⚠ LE SEUIL EST MESURÉ, PAS DEVINÉ : relevé sur tout `src/`, AUCUN fichier
     * de production n'en cite deux. Un repli (`?? "CDF"`) n'en cite qu'un, et une
     * table de taux (`{ CDF: 1, USD: 2800 }`) emploie des CLÉS, pas des chaînes.
     * Le motif ne crie donc sur rien de légitime.
     *
     * ⚠ Sa première écriture cherchait deux codes VOISINS dans une même
     * structure : elle ne reconnaissait pas `{ valeur: "CDF", label: "CDF - …" }`
     * et restait VERTE sur la mutation qu'elle devait attraper. Compter les codes
     * distincts n'a pas de forme à reconnaître.
     *
     * Les fixtures de test sont écartées : elles ont le droit de nommer deux
     * monnaies, ce qui est interdit est de DÉCIDER lesquelles existent.
     */
    const CODES =
      "CDF|USD|EUR|XAF|XOF|ZAR|NGN|KES|GHS|TZS|UGX|RWF|MAD|EGP|GBP|CHF|CAD|AUD|JPY|CNY|INR";
    const litteral = new RegExp(`["'](${CODES})["']`, "g");
    const fautifs: string[] = [];
    for (const fichier of sources) {
      const chemin = relative(RACINE, fichier);
      if (chemin.includes(".test.")) continue;
      const code = sansCommentaires(readFileSync(fichier, "utf8"));
      const vus = new Set([...code.matchAll(litteral)].map((m) => m[1]));
      if (vus.size >= 2) fautifs.push(`${chemin} : ${[...vus].sort().join(", ")}`);
    }
    expect(fautifs).toEqual([]);
  });
});

describe("le pays d'un établissement n'est jamais écrit en dur", () => {
  /**
   * ⚠ L'INSCRIPTION ENVOYAIT `country: "RDC"` EN DUR, sur les deux surfaces.
   *
   * Un marchand de Douala qui choisissait le franc CFA restait domicilié en RDC
   * - sur ses tickets, dans l'administration - et aucun écran ne lui permettait
   * de le corriger avant d'être entré dans l'application. Le pays vient
   * désormais de `SUPPORTED_COUNTRIES` / `defaultCountryForCurrency` du noyau.
   *
   * Un pays écrit en dur ne lève rien : la boutique se crée, correctement, et
   * c'est son adresse imprimée qui est fausse.
   */
  const sources = fichiers(RACINE);
  const ECRAN = "app/(auth)/inscription/etablissement.tsx";

  it("le balayage MORD : il voit l'écran d'inscription", () => {
    expect(sources.some((f) => f.endsWith(ECRAN))).toBe(true);
  });

  it("aucun fichier n'envoie un pays littéral", () => {
    const fautifs: string[] = [];
    for (const fichier of sources) {
      const code = commentairesBlanchis(readFileSync(fichier, "utf8"));
      code.split("\n").forEach((ligne, i) => {
        if (/\bcountry\s*:\s*["'`]/.test(ligne)) {
          fautifs.push(`${relative(RACINE, fichier)}:${i + 1}`);
        }
      });
    }
    expect(fautifs).toEqual([]);
  });

  it("l'écran d'inscription tire ses pays du paquet partagé", () => {
    // Le pays vient AVANT la devise et décide des devises proposées : changer
    // de pays efface celle qu'il n'emploie pas, sans en choisir une autre.
    const code = sansCommentaires(readFileSync(join(RACINE, ECRAN), "utf8"));
    expect(code).toContain("SUPPORTED_COUNTRIES");
    expect(code).toContain("deviseApresChangementDePays");
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LA FIDÉLITÉ NE SE COMPTE PLUS EN POINTS, ET UN ÉCRAN OUBLIÉ LE DIRAIT   │
 * │ ENCORE AU MARCHAND.                                                      │
 * │                                                                          │
 * │ La cagnotte est de l'ARGENT : le serveur ne porte plus ni valeur du      │
 * │ point, ni mode de calcul par tranches, ni minimum d'utilisation. Le      │
 * │ vocabulaire est ce qui restait, et c'est lui que le client lit - sur     │
 * │ l'écran d'encaissement, sur sa fiche et sur son ticket.                  │
 * │                                                                          │
 * │ Un libellé en points ne lève RIEN : l'écran s'affiche, correctement,     │
 * │ et annonce « 1 798,57 pts » sur une somme en francs. Personne ne saurait │
 * │ ce que ce nombre vaut, et c'est précisément le concept qu'on retire.     │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("la fidélité ne parle plus en points", () => {
  /**
   * La LIGNE mentionne-t-elle la fidélité ?
   *
   * ⚠ ON JUGE À LA LIGNE, PAS AU FICHIER. `feuille-encaissement.tsx` parle de
   * fidélité ET de « point de vente » dans le même fichier : un contrôle par
   * fichier crierait sur la seconde mention, et un garde-fou qui crie sur du
   * code légitime finit désactivé.
   */
  function parleDeFidelite(ligne: string): boolean {
    return /fidélit|fidelit|cagnotte|loyalty/i.test(ligne);
  }

  /**
   * Y a-t-il « point » ou « pts » dans un libellé de cette ligne ?
   *
   * ⚠ ON NE REGARDE QUE L'INTÉRIEUR DES CHAÎNES. Hors chaîne, « point » est
   * partout légitime - les classes `pt-2` de NativeWind, les points de chauffe
   * d'une tête d'impression, `@point-of-sale/receipt-printer-encoder`. Et
   * « point de vente » reste le nom du comptoir : il est exempté nommément.
   */
  function libelleEnPoints(ligne: string): boolean {
    const chaines = ligne.match(/"[^"]*"|'[^']*'|`[^`]*`/g) ?? [];
    return chaines.some((s) =>
      /\bpoints?\b|\bpts\b/i.test(s.replace(/point\s+(de vente|d'entrée)/gi, "")),
    );
  }

  it("aucun libellé de fidélité ne compte en points", () => {
    const fautifs: string[] = [];
    let balayes = 0;
    for (const f of fichiers(RACINE)) {
      const chemin = relative(RACINE, f);
      if (chemin.includes(".test.")) continue;
      // Ce garde-fou s'écrit lui-même en citant le mot qu'il interdit.
      if (chemin.endsWith("ui/doctrine.test.ts")) continue;
      // ⚠ `commentairesBlanchis` ET NON `sansCommentaires` : retirer les
      // commentaires décale tous les index, et le garde-fou NOMMERAIT une ligne
      // qui ne correspond à rien dans le fichier réel.
      const lignes = commentairesBlanchis(readFileSync(f, "utf8")).split("\n");
      for (const [i, ligne] of lignes.entries()) {
        if (!parleDeFidelite(ligne)) continue;
        balayes += 1;
        if (libelleEnPoints(ligne)) fautifs.push(`${chemin}:${i + 1}`);
      }
    }
    // ⚠ Un balayage qui ne balaie RIEN passe au vert et ne prouve rien : ce
    // dépôt l'a déjà payé cinq fois.
    expect(balayes).toBeGreaterThan(5);
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou MORD, et laisse passer ce qui est légitime", () => {
    expect(libelleEnPoints('titre="Points de fidélité"')).toBe(true);
    expect(libelleEnPoints("`${n} pts appliqués`")).toBe(true);
    expect(libelleEnPoints('label="Déduire mes points"')).toBe(true);
    // Le comptoir garde son nom, et une classe de mise en page n'est pas un
    // libellé.
    expect(libelleEnPoints('titre="Cagnotte de fidélité"')).toBe(false);
    expect(libelleEnPoints('<View className="px-4 pt-2">')).toBe(false);
    expect(libelleEnPoints('"la PAGE du point de vente"')).toBe(false);
    // Et la ligne doit parler de fidélité pour être jugée.
    expect(parleDeFidelite('titre="Cagnotte de fidélité"')).toBe(true);
    expect(parleDeFidelite('<View className="px-4 pt-2">')).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Un canal de saisie montre toujours ses prix, ou le DIT par une condition    */
/* -------------------------------------------------------------------------- */

describe("aucun bloc de canal muet", () => {
  /**
   * ┌────────────────────────────────────────────────────────────────────────┐
   * │ `prixVisibles={false}` EN DUR EST TOUJOURS UN DÉFAUT.                  │
   * │                                                                        │
   * │ `BlocCanal` ne rend alors QUE sa quantité : les champs `cout` et       │
   * │ `prix` qu'on lui passe deviennent inatteignables, en silence. La       │
   * │ feuille d'approvisionnement de masse l'a payé - `coutContenant` et     │
   * │ `coutDetail` vivaient dans son état et dans le corps envoyé, et aucun  │
   * │ écran ne les rendait. Le magasinier ne pouvait pas dire ce qu'il avait │
   * │ payé, le serveur valorisait l'entrée à l'ancien prix, et le coût moyen │
   * │ pondéré du rayon partait faux.                                         │
   * │                                                                        │
   * │ Le cas légitime - « faux sur une SORTIE, elle n'a aucun prix d'achat à │
   * │ déclarer » - s'écrit par une CONDITION (`prixVisibles={entree}`), qui  │
   * │ nomme la raison. Un littéral ne nomme rien.                            │
   * └────────────────────────────────────────────────────────────────────────┘
   */
  const EN_DUR = /prixVisibles=\{false\}/;

  it("aucun appelant ne fige `prixVisibles` à faux", () => {
    const fautifs: string[] = [];
    let appelants = 0;
    for (const f of fichiers(RACINE)) {
      const chemin = relative(RACINE, f);
      if (chemin.includes(".test.")) continue;
      if (chemin.endsWith("ui/doctrine.test.ts")) continue;
      const source = commentairesBlanchis(readFileSync(f, "utf8"));
      if (!source.includes("prixVisibles=")) continue;
      appelants += 1;
      for (const [i, ligne] of source.split("\n").entries()) {
        if (EN_DUR.test(ligne)) fautifs.push(`${chemin}:${i + 1}`);
      }
    }
    // ⚠ Un balayage qui ne balaie RIEN passe au vert et ne prouve rien.
    expect(appelants).toBeGreaterThan(0);
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou MORD, et laisse passer la condition", () => {
    expect(EN_DUR.test("prixVisibles={false}")).toBe(true);
    expect(EN_DUR.test("prixVisibles={entree}")).toBe(false);
    expect(EN_DUR.test("prixVisibles={total > 0}")).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Un libellé s'accorde à son nombre, jamais par « (s) »                       */
/* -------------------------------------------------------------------------- */

describe("aucun accord par raccourci entre parenthèses", () => {
  /**
   * ┌────────────────────────────────────────────────────────────────────────┐
   * │ « 1 OPÉRATION(S) REFUSÉE(S). ELLES NE REPARTIRONT PAS. »               │
   * │                                                                        │
   * │ Le nombre est CONNU au moment d'écrire la phrase : le raccourci n'a    │
   * │ aucune excuse, et il laisse le reste de la phrase sans accord. Douze   │
   * │ libellés le portaient, dont le bandeau même qui annonce au marchand    │
   * │ qu'une vente a été refusée. `data/accord.ts` porte la règle.           │
   * └────────────────────────────────────────────────────────────────────────┘
   */
  const RACCOURCI = /[a-zàâçéèêëîïôûùü]\((?:s|es|e|x)\)/i;

  /**
   * Les morceaux de LIBELLÉ d'un fichier, avec leur ligne : ses chaînes, ses
   * gabarits (interpolations exclues) et son texte JSX.
   *
   * ⚠ L'AST, et non des lignes. La première version cherchait le texte JSX
   *   entre `>` et `<` d'une MÊME ligne : `restant(s)` posé seul sur sa ligne
   *   lui échappait. Le balayage du back-office, écrit par AST, en a trouvé
   *   une douzaine que le motif ligne à ligne ne voyait pas.
   */
  function libellesDe(code: string): { texte: string; ligne: number }[] {
    const source = ts.createSourceFile("x.tsx", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const sortie: { texte: string; ligne: number }[] = [];
    const visiter = (n: ts.Node) => {
      if (
        ts.isStringLiteral(n) ||
        ts.isNoSubstitutionTemplateLiteral(n) ||
        ts.isTemplateHead(n) ||
        ts.isTemplateMiddle(n) ||
        ts.isTemplateTail(n) ||
        ts.isJsxText(n)
      ) {
        sortie.push({
          texte: n.text,
          ligne: source.getLineAndCharacterOfPosition(n.getStart(source)).line + 1,
        });
      }
      ts.forEachChild(n, visiter);
    };
    visiter(source);
    return sortie;
  }

  const fautes = (code: string) =>
    libellesDe(code).filter((l) => RACCOURCI.test(l.texte)).map((l) => l.ligne);

  it("aucun libellé ne s'accorde par « (s) »", () => {
    const fautifs: string[] = [];
    let balayes = 0;
    for (const f of fichiers(RACINE)) {
      const chemin = relative(RACINE, f);
      if (chemin.endsWith("ui/doctrine.test.ts")) continue;
      balayes += 1;
      for (const ligne of fautes(readFileSync(f, "utf8"))) fautifs.push(`${chemin}:${ligne}`);
    }
    expect(balayes).toBeGreaterThan(100);
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou MORD, et laisse passer le code", () => {
    expect(fautes("const t = `${n} opération(s) refusée(s)`;")).toEqual([1]);
    expect(fautes('<Text variant="caption">{n} unité(s)</Text>;')).toEqual([1]);
    expect(fautes('const l = "Article(s) choisi(s)";')).toEqual([1]);
    // Le trou de la première version : une ligne de texte JSX NUE.
    expect(fautes("<Text>\n  {n}{\" \"}\n  restant(s)\n</Text>;")).toEqual([3]);
    // Un appel de fonction n'est pas un libellé.
    expect(fautes("const x = <View>{ligne(s)}</View>;")).toEqual([]);
    expect(fautes("const t = totalSaisi(s);")).toEqual([]);
    expect(fautes("lignes.filter((s) => montant(s) < seuil);")).toEqual([]);
    // Une parenthèse de COMPTE dans un libellé n'est pas un raccourci d'accord.
    expect(fautes("const l = `${STATUT[s].label} (${parStatut.get(s) ?? 0})`;")).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* La tâche d'arrière-plan est définie AVANT l'application                     */
/* -------------------------------------------------------------------------- */

describe("la poussée d'arrière-plan est chargée au démarrage du paquet", () => {
  /**
   * ┌────────────────────────────────────────────────────────────────────────┐
   * │ UNE TÂCHE DÉFINIE TROP TARD N'EXISTE PAS AU RÉVEIL.                   │
   * │                                                                        │
   * │ `TaskManager.defineTask` doit courir dans la portée globale : quand le │
   * │ système réveille l'application pour la tâche, il n'y a ni écran ni     │
   * │ routeur. Remettre `"main": "expo-router/entry"`, ou inverser les deux  │
   * │ imports d'`index.js`, ne lèverait RIEN : la tâche resterait inscrite,  │
   * │ le système la réveillerait, et elle ne ferait rien, indéfiniment.      │
   * └────────────────────────────────────────────────────────────────────────┘
   */
  const PROJET = resolve(RACINE, "..");

  it("`package.json` désigne `index.js`", () => {
    const pkg = JSON.parse(readFileSync(join(PROJET, "package.json"), "utf8"));
    expect(pkg.main).toBe("index.js");
  });

  it("`index.js` charge la tâche AVANT le routeur", () => {
    const entree = sansCommentaires(readFileSync(join(PROJET, "index.js"), "utf8"));
    const tache = entree.indexOf('import "./src/sync/arriere-plan"');
    const routeur = entree.indexOf('import "expo-router/entry"');
    expect(tache).toBeGreaterThanOrEqual(0);
    expect(routeur).toBeGreaterThan(tache);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UNE SAISIE DE NOMBRE SE LIT PAR `lireNombre`, JAMAIS PAR `Number(…)`.   │
 * │                                                                          │
 * │ `Number(x.replace(",", ".")) || 0` rend `NaN` sur « 12 500 », que `|| 0` │
 * │ change en zéro : un comptage de tiroir s'enregistrait à zéro, une remise │
 * │ disparaissait du total, et un bouton restait fermé sans un mot. Relevé   │
 * │ le 2026-11-14 sur quatre écrans encore, après trois lots qui l'avaient   │
 * │ corrigé ailleurs : la forme revient tant que rien ne la refuse.          │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("aucune saisie de nombre lue à la main", () => {
  const MOTIF = /Number\(\s*[\w.?]+\.replace\(\s*["'],["']\s*,\s*["']\.["']\s*\)\s*\)/g;

  it("le balayage MORD", () => {
    expect('const n = Number(montant.replace(",", ".")) || 0;'.match(MOTIF)).toHaveLength(1);
    expect('computeMargin(Number(cout.replace(",", ".")))'.match(MOTIF)).toHaveLength(1);
    expect("const n = lireNombre(montant);".match(MOTIF)).toBeNull();
  });

  it("aucun fichier ne convertit une saisie par `Number(x.replace(…))`", () => {
    const tous = fichiers(RACINE);
    expect(tous.length).toBeGreaterThan(200);
    const fautifs: string[] = [];
    for (const f of tous) {
      const code = commentairesBlanchis(readFileSync(f, "utf8"));
      for (const m of code.matchAll(MOTIF)) {
        const ligne = code.slice(0, m.index).split("\n").length;
        fautifs.push(`${relative(RACINE, f)}:${ligne} - ${m[0]}`);
      }
    }
    expect(fautifs).toEqual([]);
  });
});

/**
 * Le tiret cadratin est proscrit dans tout le dépôt (CLAUDE.md, §9), libellés
 * compris : il servait de « valeur absente » dans une trentaine de rangées
 * jusqu'au 2026-11-14. On écrit « - » pour une valeur absente, et « : » ou
 * « , » pour une incise.
 */
describe("aucun tiret cadratin", () => {
  const CADRATIN = "—";

  it("aucun fichier de l'application ne porte de tiret cadratin", () => {
    const tous = fichiers(RACINE);
    expect(tous.length).toBeGreaterThan(200);
    const fautifs: string[] = [];
    for (const f of tous) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((l, i) => {
          if (l.includes(CADRATIN)) fautifs.push(`${relative(RACINE, f)}:${i + 1}`);
        });
    }
    expect(fautifs).toEqual([]);
  });
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LA DISPOSITION ADAPTATIVE A UNE SEULE SOURCE (2026-11-21).              │
 * │                                                                          │
 * │ Un écran qui décide de ses colonnes sur la largeur de la FENÊTRE se      │
 * │ trompe dès qu'une barre latérale ou un volet de liste prend de la place. │
 * │ C'est le piège que le back-office a payé avec ses seuils `sm:`. Toute    │
 * │ décision passe donc par `ui/disposition.tsx`, qui rend la largeur du     │
 * │ VOLET où l'écran est posé.                                               │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("disposition adaptative", () => {
  /** Les chaînes du code : c'est là que vivent les classes, et seulement là. */
  function chaines(source: string): string[] {
    return [...source.matchAll(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g)].map((m) => m[0]);
  }
  const PREFIXE = /(?<![\w-])(?:sm|md|lg|xl|2xl):[a-z[-]/;

  it("aucune classe n'emploie un préfixe de fenêtre (`sm:` `md:` `lg:` `xl:`)", () => {
    const tous = fichiers(RACINE);
    expect(tous.length).toBeGreaterThan(200);
    const fautifs: string[] = [];
    for (const f of tous) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      for (const c of chaines(code)) {
        if (PREFIXE.test(c)) fautifs.push(`${relative(RACINE, f)} : ${c.slice(0, 60)}`);
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("le balayage MORD sur un préfixe, et pas sur une heure ni une URL", () => {
    expect(chaines('<View className="p-4 md:p-6" />').some((c) => PREFIXE.test(c))).toBe(true);
    expect(chaines("className={`gap-2 ${x ? \"lg:flex-row\" : \"\"}`}").some((c) => PREFIXE.test(c))).toBe(true);
    expect(PREFIXE.test('"14:07"')).toBe(false);
    expect(PREFIXE.test('"https://exemple.cd"')).toBe(false);
    expect(PREFIXE.test('"active:opacity-60"')).toBe(false);
  });

  const LECTEURS = [join("ui", "disposition.tsx"), join("ui", "zone-sure.ts")];
  const LECTURE_FENETRE = /\buseWindowDimensions\s*\(|\bDimensions\s*\.\s*(?:get|addEventListener)\s*\(/;

  it("la fenêtre n'est lue que par la disposition et la zone sûre", () => {
    const fautifs: string[] = [];
    let vus = 0;
    for (const f of fichiers(RACINE)) {
      const nom = relative(RACINE, f);
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!LECTURE_FENETRE.test(code)) continue;
      vus += 1;
      if (!LECTEURS.includes(nom)) fautifs.push(nom);
    }
    expect(fautifs).toEqual([]);
    // Les deux lecteurs légitimes lisent bien : sinon le balayage ne prouve rien.
    expect(vus).toBe(LECTEURS.length);
  });

  it("le balayage VOIT une lecture de fenêtre", () => {
    expect(LECTURE_FENETRE.test("const { width } = useWindowDimensions();")).toBe(true);
    expect(LECTURE_FENETRE.test('const e = Dimensions.get("window");')).toBe(true);
    expect(LECTURE_FENETRE.test("const { largeur } = useDisposition();")).toBe(false);
  });

  it("la racine monte la disposition et le verrou d'orientation", () => {
    const racine = sansCommentaires(readFileSync(join(RACINE, "app", "_layout.tsx"), "utf8"));
    expect(racine).toMatch(/<DispositionProvider\b/);
    expect(racine).toMatch(/<VerrouOrientation\s*\/>/);
  });

  it("l'orientation n'est plus verrouillée par la configuration", () => {
    // Le verrou du TÉLÉPHONE est posé par le code : un `orientation: "portrait"`
    // revenu dans la configuration verrouillerait aussi les tablettes.
    const config = readFileSync(join(RACINE, "..", "app.config.ts"), "utf8");
    expect(config).toMatch(/orientation:\s*"default"/);
    expect(config).toMatch(/"expo-screen-orientation"/);
  });
});

describe("grilles et modales adaptatives", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ UNE GRILLE EN POURCENTAGE A LE MÊME NOMBRE DE COLONNES PARTOUT.         │
   * │                                                                          │
   * │ `basis-[45%]` faisait deux colonnes sur un téléphone de 390 points ET    │
   * │ sur le terminal de 1 920 : deux relevés de six cents points, qui se      │
   * │ lisent comme des bandeaux. `Grille` compte sur la largeur du volet.      │
   * └──────────────────────────────────────────────────────────────────────────┘
   *
   * ⚠ `100%` n'est pas une grille : une image qui remplit sa case, un filet
   * pleine largeur. On ne vise que les fractions.
   */
  const POURCENT =
    /\bbasis-\[\d+(?:\.\d+)?%\]|\bmin-w-\[\d+(?:\.\d+)?%\]|\bw-\d+\/\d+\b|width:\s*["'`](?!100%)\d{1,2}(?:\.\d+)?%["'`]/;
  const GRILLE = join("ui", "grille.tsx");
  /**
   * Exceptions NOMMÉES : un pavé numérique est TROIS colonnes par définition,
   * à toute largeur - la carte qui le porte est déjà bornée au centre d'une
   * tablette (`selecteur-quantite.tsx`). Et deux squelettes de chargement
   * dessinent une ligne de texte, pas une grille.
   */
  const NOMMEES = [
    join("features", "pos", "selecteur-quantite.tsx"),
    join("ui", "feedback.tsx"),
    join("app", "(app)", "caisses", "index.tsx"),
  ];

  it("aucune grille n'est écrite en pourcentage hors de `Grille`", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const nom = relative(RACINE, f);
      if (nom === GRILLE || NOMMEES.includes(nom)) continue;
      const code = commentairesBlanchis(readFileSync(f, "utf8"));
      code.split("\n").forEach((l, i) => {
        const m = POURCENT.exec(l);
        if (m) fautifs.push(`${nom}:${i + 1} - ${m[0]}`);
      });
    }
    expect(fautifs).toEqual([]);
    // Les exceptions désignent encore quelque chose.
    for (const nom of NOMMEES) {
      expect(POURCENT.test(commentairesBlanchis(readFileSync(join(RACINE, nom), "utf8")))).toBe(true);
    }
  });

  it("le balayage MORD sur les trois écritures, et laisse passer 100 %", () => {
    expect(POURCENT.test('<View className="min-w-0 flex-1 basis-[45%]" />')).toBe(true);
    expect(POURCENT.test('<View style={{ width: "48%" }} />')).toBe(true);
    expect(POURCENT.test('<View className="w-1/3" />')).toBe(true);
    expect(POURCENT.test('style={{ width: "100%", height: "100%" }}')).toBe(false);
  });

  /**
   * Une feuille pleine largeur sur un grand écran se lit comme un bandeau, et
   * son bouton part à l'autre bout. Toute modale décide de sa forme par la même
   * règle (`formeDeModale`), sauf `Dialog`, qui est centré par nature.
   */
  it("toute modale décide de sa forme par la règle partagée", () => {
    const fautifs: string[] = [];
    let vues = 0;
    for (const f of fichiers(RACINE)) {
      const nom = relative(RACINE, f);
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (!/<Modal\b/.test(code)) continue;
      vues += 1;
      if (nom === join("ui", "dialog.tsx")) continue;
      if (!/\bformeDeModale\s*\(/.test(code)) fautifs.push(nom);
    }
    expect(vues).toBeGreaterThanOrEqual(3);
    expect(fautifs).toEqual([]);
  });
});

describe("écrans adaptatifs", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ UN NOMBRE DE COLONNES ÉCRIT EN DUR EST LE MÊME PARTOUT.                 │
   * │                                                                          │
   * │ `numColumns={2}` donnait deux cartes sur le téléphone ET sur le          │
   * │ terminal de 1 920 points : la grille du comptoir se lisait en bandeaux.  │
   * │ Le nombre se calcule sur la largeur du volet (`colonnesPour`, ou la      │
   * │ règle du comptoir), jamais à la main.                                    │
   * └──────────────────────────────────────────────────────────────────────────┘
   */
  const COLONNES_EN_DUR = /\bnumColumns\s*(?:=\s*\{|:)\s*\d|<DataList\b[^>]*\bcolonnes=\{\s*\d/;

  it("aucun nombre de colonnes n'est écrit en dur", () => {
    const fautifs: string[] = [];
    let vus = 0;
    for (const f of fichiers(RACINE)) {
      const code = commentairesBlanchis(readFileSync(f, "utf8"));
      if (/\bnumColumns\b/.test(code)) vus += 1;
      // Une balise `DataList` s'écrit sur plusieurs lignes : on la lit d'un
      // seul tenant, sans quoi `colonnes={2}` trois lignes plus bas échappe.
      const aplati = code.replace(/\s+/g, " ");
      const m = COLONNES_EN_DUR.exec(aplati);
      if (m) fautifs.push(`${relative(RACINE, f)} - ${m[0].slice(-40)}`);
    }
    expect(fautifs).toEqual([]);
    // La grille du comptoir et `DataList` portent bien un `numColumns` :
    // sinon le balayage ne regarde rien.
    expect(vus).toBeGreaterThanOrEqual(2);
  });

  it("le balayage MORD sur `numColumns` et sur `colonnes` d'une liste", () => {
    expect(COLONNES_EN_DUR.test("<FlatList numColumns={2} />")).toBe(true);
    expect(COLONNES_EN_DUR.test("{ numColumns: 3 }")).toBe(true);
    expect(COLONNES_EN_DUR.test('<DataList donnees={x} colonnes={2} cle={c} />')).toBe(true);
    expect(COLONNES_EN_DUR.test("<FlatList numColumns={colonnes} />")).toBe(false);
    // Les colonnes d'un TABLEAU sont des définitions, pas un nombre.
    expect(COLONNES_EN_DUR.test("<Tableau colonnes={colonnesDevise} />")).toBe(false);
  });

  /**
   * `plein` retire aussi la GOUTTIÈRE de la page : réservé aux écrans qui
   * veulent chaque point (la grille du comptoir et son panneau, le viseur du
   * scan). Une page ordinaire reste en `page`, qui couvre la largeur elle aussi
   * mais garde sa marge, et range ses cartes en colonnes par `Flux`.
   *
   * ⚠ Le gabarit s'écrit en LITTÉRAL, pour que ce balayage le voie : un
   * `gabarit={g}` calculé lui échapperait.
   */
  const PLEIN_NOMMES = [join("app", "(app)", "(tabs)", "vendre.tsx"), join("app", "(app)", "pos", "scan.tsx")];

  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ LE BOUTON QUI VALIDE UNE FEUILLE VIT DANS SON PIED.                     │
   * │                                                                          │
   * │ Relevé sur le rk3568 : clavier ouvert, « Enregistrer » restait dans le   │
   * │ défilement, sous le bord de la carte, et rien ne disait qu'il existait. │
   * │ Le pied, lui, est un frère du défilement : il reste au-dessus du clavier.│
   * └──────────────────────────────────────────────────────────────────────────┘
   */
  it("toute feuille qui porte un champ de saisie a un pied", () => {
    const CHAMP = /<(?:Input|ChampMontant)\b/;
    const avecFeuille = fichiers(RACINE, [".tsx"])
      .filter((f) => !f.endsWith(".test.tsx") && !f.endsWith(join("ui", "sheet.tsx")))
      .map((f) => ({ nom: relative(RACINE, f), code: sansCommentaires(readFileSync(f, "utf8")) }))
      .filter(({ code }) => /<Sheet\b/.test(code) && CHAMP.test(code) && /<Button\b/.test(code));
    // Un balayage qui ne trouve rien passerait au vert sans rien démontrer.
    expect(avecFeuille.length).toBeGreaterThan(12);
    expect(avecFeuille.filter(({ code }) => !/(?<![-\w])pied=\{/.test(code)).map((x) => x.nom)).toEqual([]);
  });

  /**
   * Un écran ne promet pas une version à venir : « arrive au lot 10 » a survécu
   * au lot 10, sur un bouton grisé, devant le marchand.
   */
  it("aucun libellé n'annonce un lot de développement", () => {
    const tous = fichiers(RACINE, [".tsx"]).filter((f) => !f.endsWith(".test.tsx"));
    expect(tous.length).toBeGreaterThan(200);
    const fautifs = tous
      .filter((f) => /\barrive(?:ra)?\s+au\s+lot\s+\d/i.test(sansCommentaires(readFileSync(f, "utf8"))))
      .map((f) => relative(RACINE, f));
    expect(fautifs).toEqual([]);
  });

  it("le gabarit « plein » est réservé au comptoir, et tout gabarit est écrit en littéral", () => {
    const fautifs: string[] = [];
    for (const f of fichiers(RACINE)) {
      const nom = relative(RACINE, f);
      if (nom === join("ui", "screen.tsx")) continue;
      const code = sansCommentaires(readFileSync(f, "utf8"));
      if (/\bgabarit=\{/.test(code)) fautifs.push(`${nom} : gabarit calculé`);
      if (/\bgabarit="plein"/.test(code) && !PLEIN_NOMMES.includes(nom)) fautifs.push(`${nom} : gabarit plein`);
    }
    expect(fautifs).toEqual([]);
    for (const nom of PLEIN_NOMMES) {
      expect(sansCommentaires(readFileSync(join(RACINE, nom), "utf8"))).toMatch(/\bgabarit="plein"/);
    }
  });

  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ UNE ROUTE DE FICHE EST UNE ENVELOPPE.                                   │
   * │                                                                          │
   * │ La même fiche sert la route (téléphone, petite tablette) ET le volet de │
   * │ droite d'une liste (grand écran). Une fiche qui lirait son identifiant  │
   * │ dans l'URL resterait vide dans le volet ; une fiche qui sortirait par   │
   * │ `router.back()` ferait quitter la LISTE au lieu de refermer le volet.   │
   * │ Le corps vit donc dans `features/<module>/fiche-<nom>.tsx`, lit         │
   * │ `useIdDeFiche()` et sort par `useSortieDeFiche()`.                      │
   * └──────────────────────────────────────────────────────────────────────────┘
   */
  function routesDeFiche(): string[] {
    return fichiers(join(RACINE, "app")).filter((f) => {
      const nom = f.split("/").pop() ?? "";
      const parent = f.split("/").slice(-2, -1)[0] ?? "";
      return /^\[[^\]]+\]\.tsx$/.test(nom) || (nom === "index.tsx" && /^\[[^\]]+\]$/.test(parent));
    });
  }
  const ENVELOPPE =
    /^import \{ (Fiche\w+) \} from "@\/features\/([\w/-]+)";\s*export default function \w+\(\) \{\s*return <\1 \/>;\s*\}\s*$/;

  it("toute route de fiche est une enveloppe d'une fiche de `features/`", () => {
    const routes = routesDeFiche();
    expect(routes.length).toBeGreaterThanOrEqual(15);
    const fautifs: string[] = [];
    for (const f of routes) {
      const code = sansCommentaires(readFileSync(f, "utf8")).trim();
      if (!ENVELOPPE.test(code)) fautifs.push(relative(RACINE, f));
    }
    expect(fautifs).toEqual([]);
  });

  it("toute fiche lit son identifiant et sort par le volet, jamais par l'URL", () => {
    const fiches = new Set<string>();
    for (const f of routesDeFiche()) {
      const m = ENVELOPPE.exec(sansCommentaires(readFileSync(f, "utf8")).trim());
      if (m) fiches.add(join(RACINE, "features", `${m[2]}.tsx`));
    }
    expect(fiches.size).toBeGreaterThanOrEqual(15);
    const fautifs: string[] = [];
    for (const f of fiches) {
      const code = sansCommentaires(readFileSync(f, "utf8"));
      const nom = relative(RACINE, f);
      if (!/\buseIdDeFiche\s*\(/.test(code)) fautifs.push(`${nom} : sans useIdDeFiche`);
      if (!/\buseSortieDeFiche\s*\(/.test(code)) fautifs.push(`${nom} : sans useSortieDeFiche`);
      if (/\buseLocalSearchParams\b/.test(code)) fautifs.push(`${nom} : lit l'URL`);
      if (/\brouter\s*\.\s*back\s*\(/.test(code)) fautifs.push(`${nom} : sort par router.back`);
    }
    expect(fautifs).toEqual([]);
  });

  it("le balayage d'enveloppe MORD sur une route qui porte un corps", () => {
    const ok = 'import { FicheVente } from "@/features/ventes/fiche-vente";\n\nexport default function E() {\n  return <FicheVente />;\n}\n';
    expect(ENVELOPPE.test(ok.trim())).toBe(true);
    expect(ENVELOPPE.test(ok.replace("return <FicheVente />;", "const x = 1;\n  return <FicheVente />;").trim())).toBe(false);
    expect(ENVELOPPE.test(`import { useState } from "react";\n${ok}`.trim())).toBe(false);
  });

  /**
   * Les listes qui ouvrent une fiche la posent à côté d'elles sur un grand
   * écran. Une liste qui pousserait sa fiche à la main enverrait le marchand
   * sur un écran de 1 664 points pour lire une vente, et lui ferait perdre sa
   * place dans la liste à chaque pièce.
   *
   * ⚠ La fiche d'un ENTREPÔT reste poussée depuis le hub Stock, et c'est
   * voulu : un concentrateur n'est pas une liste, et l'écraser sur 360 points
   * coûterait plus qu'il ne rapporte. La fiche de CLÔTURE aussi : on y vient
   * pour compter un tiroir, pas pour parcourir.
   */
  const LISTES_A_VOLET = [
    join("app", "(app)", "vente", "historique.tsx"),
    join("app", "(app)", "vente", "reglements.tsx"),
    join("app", "(app)", "(tabs)", "articles.tsx"),
    join("app", "(app)", "(tabs)", "inventaire.tsx"),
    join("app", "(app)", "(tabs)", "contacts.tsx"),
    join("app", "(app)", "creances", "index.tsx"),
    join("app", "(app)", "rayon", "index.tsx"),
    join("app", "(app)", "transfert", "index.tsx"),
    join("app", "(app)", "ajustement", "index.tsx"),
    join("app", "(app)", "requisition", "index.tsx"),
    join("app", "(app)", "retour", "index.tsx"),
    join("app", "(app)", "devis", "index.tsx"),
    join("app", "(app)", "depense", "index.tsx"),
    join("app", "(app)", "caisses", "index.tsx"),
  ];

  it("les listes qui ouvrent une fiche passent par `useListeFiche`, vers une route d'enveloppe", () => {
    const routes = new Set(
      routesDeFiche().map((f) => {
        const segments = relative(join(RACINE, "app"), f).split("/").filter((s) => !/^\(.*\)$/.test(s));
        if (segments[segments.length - 1] === "index.tsx") segments.pop();
        return `/${segments.join("/").replace(/\.tsx$/, "").replace(/\[[^\]]+\]/, "${id}")}`;
      })
    );
    const fautifs: string[] = [];
    for (const nom of LISTES_A_VOLET) {
      const code = sansCommentaires(readFileSync(join(RACINE, nom), "utf8"));
      if (!/\buseListeFiche\s*\(/.test(code)) {
        fautifs.push(`${nom} : sans useListeFiche`);
        continue;
      }
      const chemins = [...code.matchAll(/chemin:\s*\(\w+\)\s*=>\s*`([^`]+)`/g)].map((m) => m[1].replace(/\$\{\w+\}/, "${id}"));
      if (chemins.length === 0) fautifs.push(`${nom} : aucun chemin lisible`);
      for (const c of chemins) if (!routes.has(c)) fautifs.push(`${nom} : ${c} n'est pas une route d'enveloppe`);
    }
    // Et la liste nommée est COMPLÈTE : une liste à volet ajoutée demain y
    // entre, sans quoi elle échapperait au contrôle de son chemin.
    for (const f of fichiers(join(RACINE, "app"))) {
      const nom = relative(RACINE, f);
      if (/\buseListeFiche\s*\(/.test(sansCommentaires(readFileSync(f, "utf8"))) && !LISTES_A_VOLET.includes(nom)) {
        fautifs.push(`${nom} : appelle useListeFiche sans figurer dans LISTES_A_VOLET`);
      }
    }
    expect(fautifs).toEqual([]);
  });
});

describe("le lecteur de codes du comptoir", () => {
  it("un seul fichier charge le module natif `LecteurCodes`", () => {
    const tous = fichiers(RACINE);
    expect(tous.length).toBeGreaterThan(200);
    const chargeurs = tous
      .filter((f) => /requireOptionalNativeModule\b[^(]*\(\s*["']LecteurCodes["']/.test(sansCommentaires(readFileSync(f, "utf8"))))
      .map((f) => relative(RACINE, f));
    // Un second chargeur serait un second abonné : chaque touche lue deux fois,
    // donc un scan ouvert deux fois.
    expect(chargeurs).toEqual(["features/pos/lecteur-codes.ts"]);
  });

  it("la recherche du comptoir porte le `nativeID` que le module laisse écrire", () => {
    // Sans lui, le module prendrait la recherche pour un AUTRE champ : il la
    // laisserait passer, et l'Entrée d'un scan validerait aussi la recherche.
    const code = sansCommentaires(readFileSync(join(RACINE, "app/(app)/(tabs)/vendre.tsx"), "utf8"));
    expect(code).toMatch(/nativeID=\{CHAMP_RECHERCHE_COMPTOIR\}/);
    const lecteur = readFileSync(join(RACINE, "features/pos/lecteur-codes.ts"), "utf8");
    expect(lecteur).toMatch(/champRecherche:\s*CHAMP_RECHERCHE_COMPTOIR/);
  });

  it("tout écran de vente qui scanne passe par `useScanComptoir`", () => {
    const ecrans = ["app/(app)/(tabs)/vendre.tsx", "app/(app)/pos/panier.tsx", "app/(app)/pos/scan.tsx"];
    const fautifs = ecrans.filter(
      (e) => !/\buseScanComptoir\s*\(/.test(sansCommentaires(readFileSync(join(RACINE, e), "utf8")))
    );
    expect(fautifs).toEqual([]);
  });
});

describe("les cibles tactiles passent par leur propriétaire", () => {
  /**
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ ON VISAIT UNE ENTRÉE ET ON DÉCLENCHAIT SA VOISINE.                       │
   * │                                                                          │
   * │ Deux causes que ce bloc ferme pour de bon. Un `hitSlop` posé dans un     │
   * │ écran fait chevaucher deux zones, et Android donne la bande commune à    │
   * │ celle du DESSOUS. Une hauteur écrite en classe (`h-11`, `min-h-[44px]`)  │
   * │ ne grandit pas sur le terminal, où un point vaut 0,12 mm : une entrée de │
   * │ 44 points y fait cinq millimètres. Une cible se lit dans `useCibles()`, │
   * │ et seul un contrôle COMPACT de `src/ui/` déborde, verticalement.         │
   * └──────────────────────────────────────────────────────────────────────────┘
   */

  /**
   * Une hauteur ou une largeur sous 12 (48 points) écrite en classe, ou en
   * pixels. ⚠ `min-w-0` n'est pas une taille mais l'autorisation de rétrécir
   * dans une rangée, et `w-1/3` une proportion : les deux passent.
   */
  const TAILLE_A_LA_MAIN = /(?<=^|[\s"'`{])(?:min-)?[hw]-(?:(\d{1,2})\b(?!\/)|\[\d+(?:\.\d+)?(?:px)?\])/g;

  function tailleFautive(classes: string): string | null {
    for (const m of classes.matchAll(TAILLE_A_LA_MAIN)) {
      if (m[1] === undefined) return m[0];
      const n = Number(m[1]);
      if (n > 0 && n < 12) return m[0];
    }
    return null;
  }

  interface Appui {
    fichier: string;
    ligne: number;
    classes: string;
    hitSlop: string | null;
  }

  /** Chaque `<Pressable>` d'un fichier, avec sa classe et son débord écrits. */
  function appuis(chemin: string): Appui[] {
    const code = readFileSync(chemin, "utf8");
    const source = ts.createSourceFile(chemin, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const sortie: Appui[] = [];
    const visiter = (n: ts.Node) => {
      if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n.tagName.getText(source) === "Pressable") {
        let classes = "";
        let hitSlop: string | null = null;
        for (const a of n.attributes.properties) {
          if (!ts.isJsxAttribute(a) || !a.initializer) continue;
          const nom = a.name.getText(source);
          if (nom === "className") classes = a.initializer.getText(source);
          if (nom === "hitSlop") hitSlop = a.initializer.getText(source);
        }
        const ligne = source.getLineAndCharacterOfPosition(n.getStart(source)).line + 1;
        sortie.push({ fichier: relative(RACINE, chemin), ligne, classes, hitSlop });
      }
      ts.forEachChild(n, visiter);
    };
    visiter(source);
    return sortie;
  }

  const horsDeUi = () =>
    fichiers(RACINE).filter((f) => f.endsWith(".tsx") && !relative(RACINE, f).startsWith(`ui${"/"}`));

  it("le balayage voit bien les appuis des écrans", () => {
    const tous = horsDeUi().flatMap(appuis);
    // Un balayage qui ne trouve rien passe au vert et ne prouve rien.
    expect(tous.length).toBeGreaterThan(40);
  });

  it("aucun appui hors de `src/ui/` n'écrit sa taille en classe", () => {
    const fautifs = horsDeUi()
      .flatMap(appuis)
      .map((a) => ({ a, t: tailleFautive(a.classes) }))
      .filter(({ t }) => t !== null)
      .map(({ a, t }) => `${a.fichier}:${a.ligne} ${t}`);
    expect(fautifs).toEqual([]);
  });

  it("aucun appui hors de `src/ui/` ne déborde, sauf un contrôle compact calculé", () => {
    const fautifs = horsDeUi()
      .flatMap(appuis)
      .filter((a) => a.hitSlop !== null && !/^\{\s*debordCompact\(/.test(a.hitSlop))
      .map((a) => `${a.fichier}:${a.ligne} hitSlop=${a.hitSlop}`);
    expect(fautifs).toEqual([]);
  });

  it("le garde-fou VOIT une taille à la main, et laisse passer le légitime", () => {
    expect(tailleFautive('"h-11 w-11 items-center"')).toBe("h-11");
    expect(tailleFautive('"min-h-[44px] px-3"')).toBe("min-h-[44px]");
    expect(tailleFautive('`flex-row ${a ? "h-9" : ""}`')).toBe("h-9");
    expect(tailleFautive('"h-12 w-full"')).toBeNull();
    expect(tailleFautive('"min-w-0 flex-1 px-4"')).toBeNull();
    expect(tailleFautive('"w-1/3 p-1"')).toBeNull();
    expect(tailleFautive('"shadow-md rounded-lg"')).toBeNull();
  });

  it("`HIT` n'est lu que par les primitives : un écran lit `useCibles()`", () => {
    const LIT_HIT = /\bHIT\b/;
    const lecteurs = fichiers(RACINE)
      .filter((f) => LIT_HIT.test(sansCommentaires(readFileSync(f, "utf8"))))
      .map((f) => relative(RACINE, f))
      .sort();
    expect(lecteurs).toEqual([join("ui", "index.ts"), join("ui", "pressable.tsx"), join("ui", "tokens.ts")].sort());
  });

  it("la police du système ne se coupe que sur les libellés AJUSTÉS à une largeur fixe", () => {
    // Ailleurs, couper le réglage d'accessibilité laisserait un marchand
    // malvoyant sans recours. Le rail et les onglets l'intègrent eux-mêmes
    // dans le corps qu'ils calculent (`facteur × useEchelleSysteme()`).
    const COUPE = /\b(?:tabBar)?[aA]llowFontScaling\s*[:=]\s*\{?\s*false/;
    const coupeurs = fichiers(RACINE)
      .filter((f) => COUPE.test(sansCommentaires(readFileSync(f, "utf8"))))
      .map((f) => relative(RACINE, f))
      .sort();
    expect(coupeurs).toEqual(
      [join("app", "(app)", "(tabs)", "_layout.tsx"), join("navigation", "barre-laterale.tsx")].sort()
    );
  });
});

describe("personne ne surveille `sync_state` pour savoir si une table est tirée", () => {
  // Le tirage écrit dans `sync_state` à chaque page de CHAQUE table : un écran
  // qui la surveille se relit des centaines de fois par cycle. « La table des
  // disponibilités est-elle tirée ? » passe par `useAssortimentTire`, qui ne
  // réveille que quand la réponse change. Seul l'écran Synchronisation, qui
  // AFFICHE l'état de chaque table, a une raison de la surveiller.
  const PERMIS = [join("app", "(app)", "appareil", "synchronisation.tsx")];

  it("aucune liste de tables surveillées ne nomme `sync_state`", () => {
    const balayes = fichiers(RACINE);
    expect(balayes.length).toBeGreaterThan(200);
    const fautifs = balayes
      .map((f) => relative(RACINE, f))
      .filter((rel) => !PERMIS.includes(rel) && !rel.startsWith(join("db", "schema")))
      .filter((rel) => /"sync_state"/.test(sansCommentaires(readFileSync(join(RACINE, rel), "utf8"))))
      .filter((rel) => rel !== join("data", "assortiment-tire.ts"));
    expect(fautifs).toEqual([]);
  });
});

describe("les lots et leurs dates de péremption", () => {
  it("un seul fichier lit `stockBatches` : la date d'un lot ne se lit pas ailleurs", () => {
    // La date d'un lot est rangée en minuit UTC. La lire ailleurs, c'est risquer
    // `new Date(...)` en heure locale, donc un lot périmé un jour trop tôt ou
    // trop tard, sur le comptoir qui en refuse la vente.
    const tous = fichiers(RACINE);
    expect(tous.length).toBeGreaterThan(200);
    const lecteurs = tous
      .map((f) => relative(RACINE, f))
      .filter((rel) => !rel.startsWith(join("db", "schema")))
      .filter((rel) => /\bstockBatches\b/.test(sansCommentaires(readFileSync(join(RACINE, rel), "utf8"))));
    expect(lecteurs).toEqual([join("data", "peremption.ts")]);
  });

  it("aucune requête SQL brute ne lit `stock_batches` hors de ce même fichier", () => {
    const fautifs = fichiers(RACINE)
      .map((f) => relative(RACINE, f))
      .filter((rel) => !rel.startsWith(join("db", "schema")) && !rel.startsWith(join("db", "tables")))
      .filter((rel) => rel !== join("data", "peremption.ts"))
      .filter((rel) => /\bfrom\s+stock_batches\b|\bjoin\s+stock_batches\b/i.test(sansCommentaires(readFileSync(join(RACINE, rel), "utf8"))));
    expect(fautifs).toEqual([]);
  });
});
