/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ CE TEST LIT LE SQL ENGENDRÉ, PAS SEULEMENT LA DÉCISION.                 │
 * │                                                                          │
 * │ Une condition mal formée ne lève pas à la compilation : elle lève à      │
 * │ l'exécution, et `useLecture` avale ses erreurs - l'écran se vide         │
 * │ simplement, ce qui se lit comme un catalogue absent. C'est très          │
 * │ exactement le défaut que T1 vient de refermer, et on ne le rouvre pas    │
 * │ par la porte d'à côté.                                                   │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { QueryBuilder } from "drizzle-orm/sqlite-core";

import type { MembrePerimetre } from "@vente-facile/core";

import { products, stocks } from "@/db/schema";

import {
  conditionDisponibleOuEnFile,
  conditionLigneDisponible,
  estTiree,
} from "./assortiment-regles";
import {
  conditionCatalogue,
  entrepotsDuCatalogue,
} from "./perimetre-catalogue";

/** Le SQL que la condition produit, tel que SQLite le recevra. */
function sqlDe(entrepots: string[] | null, assortiment = false) {
  const q = new QueryBuilder()
    .select({ id: products.id })
    .from(products)
    .where(conditionCatalogue(entrepots, assortiment));
  return q.toSQL();
}

/** Un membre au sens du noyau. */
function m(
  role: MembrePerimetre["role"],
  affectes: string[] = [],
  consulteTout = false
): MembrePerimetre {
  return {
    role,
    consulteTout,
    voitCollegues: false,
    affectes: affectes.map((id) => ({ id, name: id })),
  };
}

describe("les entrepôts qui bornent le catalogue", () => {
  it("le propriétaire n'a AUCUNE restriction", () => {
    // `null`, jamais `[]` : son accès vient de son rôle, pas d'une affectation.
    expect(entrepotsDuCatalogue(m("owner"))).toBeNull();
    expect(entrepotsDuCatalogue(m("owner", ["wh-1"]))).toBeNull();
  });

  it("« Consulter tous » voit par défaut le catalogue de SES entrepôts", () => {
    // Décision du 2026-11-16 : la case ouvre la lecture de tout SUR DEMANDE,
    // par un filtre. L'onglet Articles n'en a pas : il garde le défaut, comme
    // le serveur sans `all_warehouses`.
    expect(entrepotsDuCatalogue(m("manager", ["a"], true))).toEqual(["a"]);
    expect(entrepotsDuCatalogue(m("cashier", ["a"], true))).toEqual(["a"]);
  });

  it("un rôle borné rend SES dépôts", () => {
    expect(entrepotsDuCatalogue(m("cashier", ["wh-1"]))).toEqual(["wh-1"]);
    expect(entrepotsDuCatalogue(m("manager", ["a", "b"]))).toEqual(["a", "b"]);
  });

  it("un rôle borné SANS affectation rend une liste vide, et non `null`", () => {
    // ┌──────────────────────────────────────────────────────────────────┐
    // │ LES DEUX SONT OPPOSÉS : `null` ouvre tout, `[]` ne laisse passer │
    // │ que les articles non suivis. Les confondre ouvrirait le catalogue│
    // │ entier au membre qui n'a droit à rien.                           │
    // └──────────────────────────────────────────────────────────────────┘
    expect(entrepotsDuCatalogue(m("manager"))).toEqual([]);
    expect(entrepotsDuCatalogue(m(null))).toEqual([]);
  });
});

describe("la condition SQL du catalogue", () => {
  it("ne borne RIEN pour le propriétaire", () => {
    expect(conditionCatalogue(null)).toBeUndefined();
    expect(sqlDe(null).sql).not.toMatch(/where/i);
  });

  it("sans dépôt accessible, seuls les articles non suivis passent", () => {
    const { sql, params } = sqlDe([]);
    expect(sql).toMatch(/"track_inventory" = \?/);
    expect(params).toEqual([0]);
    // Aucune sous-requête : il n'y a aucun dépôt où chercher.
    expect(sql).not.toMatch(/exists/i);
  });

  it("borne par une SOUS-REQUÊTE, jamais par une jointure", () => {
    // ┌──────────────────────────────────────────────────────────────────┐
    // │ La relation est INVERSE : un article porte une ligne de stock    │
    // │ PAR entrepôt. Une jointure le rendrait une fois par dépôt        │
    // │ accessible, ce qui fausserait aussi les `count(*)`. Le serveur    │
    // │ s'en sort par `distinct()` ; une sous-requête l'évite à la source.│
    // └──────────────────────────────────────────────────────────────────┘
    const { sql, params } = sqlDe(["wh-1", "wh-2"]);
    expect(sql).toMatch(/exists/i);
    expect(sql).not.toMatch(/join/i);
    expect(sql).not.toMatch(/distinct/i);
    expect(params).toEqual([0, "wh-1", "wh-2"]);
  });

  it("l'article non suivi reste visible, et c'est la moitié de la règle", () => {
    // Un service, une prestation, un emballage interne n'a de ligne de stock
    // dans AUCUN entrepôt : l'écarter le rendrait invendable partout.
    expect(sqlDe(["wh-1"]).sql).toMatch(/"track_inventory" = \? or exists/i);
  });

  it("la sous-requête lie bien l'article à SES lignes de stock", () => {
    // Sans la corrélation, `exists` serait vrai dès qu'un stock existe
    // quelque part : la condition laisserait passer tout le catalogue.
    const { sql } = sqlDe(["wh-1"]);
    expect(sql).toMatch(/"product_id" = "products"\."id"/);
    expect(sql).toMatch(/"warehouse_id" in/);
  });
});

describe("la condition SQL, une fois la disponibilité tirée", () => {
  it("borne par la DISPONIBILITÉ, plus par le stock", () => {
    const { sql, params } = sqlDe(["wh-1", "wh-2"], true);
    expect(sql).toMatch(/exists/i);
    expect(sql).toMatch(/"product_availabilities"/);
    expect(sql).not.toMatch(/"stocks"/);
    expect(params).toEqual(expect.arrayContaining(["wh-1", "wh-2"]));
  });

  it("un article non suivi suit la MÊME règle : plus d'exception", () => {
    // Un service se rend disponible comme le reste (décision 3).
    expect(sqlDe(["wh-1"], true).sql).not.toMatch(/track_inventory/);
  });

  it("une ligne RETIRÉE ne rend pas l'article disponible", () => {
    // Un retrait est une pierre tombale : la ligne reste, `is_deleted` dit tout.
    const { sql, params } = sqlDe(["wh-1"], true);
    expect(sql).toMatch(/"is_deleted" = \?/);
    expect(params).toContain(0);
  });

  it("la sous-requête lie bien la disponibilité à L'ARTICLE de la ligne", () => {
    expect(sqlDe(["wh-1"], true).sql).toMatch(/"product_id" = "products"\."id"/);
  });

  it("aucun entrepôt : AUCUN article, jamais « tout »", () => {
    expect(sqlDe([], true).sql).toMatch(/1 = 0/);
  });

  it("le propriétaire n'est toujours pas borné", () => {
    expect(conditionCatalogue(null, true)).toBeUndefined();
  });
});

describe("les gestes encore en file comptent dans une saisie", () => {
  // Le geste hors ligne n'écrit pas la table tirée : sans ces deux moitiés,
  // un article rendu disponible resterait introuvable dans la feuille qui
  // vient de le rendre disponible, et un article retiré y resterait proposé.
  const sqlEnFile = (ajoutes: string[], retires: string[]) =>
    new QueryBuilder()
      .select({ id: products.id })
      .from(products)
      .where(conditionDisponibleOuEnFile("wh-1", ajoutes, retires))
      .toSQL();

  it("sans geste en file, la seule table tirée", () => {
    const { sql, params } = sqlEnFile([], []);
    expect(sql).toMatch(/exists/i);
    expect(sql).not.toMatch(/"products"\."id" (not )?in/);
    expect(params).toContain("wh-1");
  });

  it("un ajout en file : OU ses articles, nommés", () => {
    const { sql, params } = sqlEnFile(["p-1", "p-2"], []);
    expect(sql).toMatch(/exists .* or "products"\."id" in \(\?, \?\)/i);
    expect(params).toEqual(expect.arrayContaining(["wh-1", "p-1", "p-2"]));
  });

  it("un retrait en file : la table tirée MOINS ses articles", () => {
    const { sql, params } = sqlEnFile([], ["p-9"]);
    expect(sql).toMatch(/exists .* and "products"\."id" not in \(\?\)/i);
    expect(params).toEqual(expect.arrayContaining(["wh-1", "p-9"]));
  });

  it("les deux : (table MOINS retraits) OU ajouts", () => {
    const { sql } = sqlEnFile(["p-1"], ["p-9"]);
    expect(sql).toMatch(/not in \(\?\)\) or "products"\."id" in \(\?\)/i);
  });
});

describe("une ligne de stock ne se montre que disponible dans SON entrepôt", () => {
  it("la paire est corrélée à la ligne courante", () => {
    const { sql } = new QueryBuilder()
      .select({ id: stocks.id })
      .from(stocks)
      .where(conditionLigneDisponible())
      .toSQL();
    expect(sql).toMatch(/"product_id" = "stocks"\."product_id"/);
    expect(sql).toMatch(/"warehouse_id" = "stocks"\."warehouse_id"/);
    expect(sql).toMatch(/"is_deleted" = \?/);
  });
});

describe("la règle ne s'applique qu'une fois la table tirée EN ENTIER", () => {
  // Appliquée sur la table vide du premier tirage, elle viderait le comptoir
  // et toutes les listes : le caissier croirait son catalogue perdu.
  it("jamais tirée", () => expect(estTiree(null)).toBe(false));
  it("tirée en partie", () =>
    expect(estTiree({ complet: new Date(), suite: true })).toBe(false));
  it("commencée sans jamais finir", () =>
    expect(estTiree({ complet: null, suite: false })).toBe(false));
  it("tirée en entier", () => expect(estTiree({ complet: new Date(), suite: false })).toBe(true));
});

/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ CE TEST LIT LA SOURCE DU SERVEUR, IL NE RECOPIE PAS SA RÈGLE.           │
 * │                                                                          │
 * │ Une règle de périmètre écrite à deux endroits finit par donner deux      │
 * │ périmètres, et ce dépôt l'a déjà payé : `CashMovementViewSet` et         │
 * │ `reports/_scope_cash_movements` en portaient deux. Ici la divergence se  │
 * │ verrait encore moins : les deux surfaces rendraient simplement des       │
 * │ catalogues différents.                                                   │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("parité avec la règle du serveur", () => {
  const SOURCE = join(__dirname, "../../../../backend/apps/inventory/assortiment.py");

  function corpsDe(nom: string): string {
    const code = readFileSync(SOURCE, "utf8");
    const debut = code.indexOf(`def ${nom}(`);
    // Un fichier ou une fonction introuvable doit faire ÉCHOUER ce test en le
    // nommant, jamais le faire passer : un garde-fou muet est pire qu'aucun.
    expect(debut).toBeGreaterThanOrEqual(0);
    const suite = code.indexOf("\ndef ", debut + 1);
    return code.slice(debut, suite === -1 ? undefined : suite);
  }

  it("`None` ouvre tout, `[]` ne laisse RIEN passer, comme ici", () => {
    const corps = corpsDe("filtrer_disponibles");
    expect(corps).toMatch(/if ids is None:\s*\n\s*return queryset/);
    expect(corps).toMatch(/if not ids:\s*\n\s*return queryset\.none\(\)/);
    expect(corps).toMatch(/q_disponible\(ids/);
  });

  it("le serveur lit la même table, par l'article, sur les lignes non retirées", () => {
    expect(corpsDe("q_disponible")).toMatch(/product_id=OuterRef\(champ\), warehouse_id__in=/);
    expect(corpsDe("disponibilites_vivantes")).toMatch(/is_deleted=False/);
  });

  it("aucune exception pour les articles non suivis, côté serveur non plus", () => {
    expect(corpsDe("filtrer_disponibles")).not.toMatch(/track_inventory/);
  });
});
