import { readFileSync } from "fs";
import { join } from "path";

import { CODES_CONSEILLES, CODES_DE_RETRAIT, conseilDuRefus } from "./conseils-refus";

/**
 * Les codes de refus d'un RETRAIT, lus dans la source du serveur
 * (`bloquants_par_paire` et `_documents_ouverts`), jamais recopiés : une
 * liste tenue à la main dériverait, et le code oublié tomberait sans conseil.
 */
function codesDeRetraitDuServeur(): string[] {
  const source = readFileSync(
    join(__dirname, "../../../../../backend/apps/inventory/assortiment.py"),
    "utf8"
  );
  const debut = source.indexOf("def bloquants_par_paire(");
  const fin = source.indexOf("def bloquants_de_retrait(");
  const section = source.slice(debut, fin);
  return [...section.matchAll(/\n\s+'([a-z]+(?:_[a-z]+)+)',\n/g)].map((m) => m[1]!);
}

describe("le conseil d'une opération refusée", () => {
  it("chaque code que le serveur rend a son geste", () => {
    // Les codes remarquables du journal (`apps/core/exceptions.py`,
    // `apps/sync/handlers.py`) : un code sans conseil laisserait le marchand
    // devant « Abandonner » sans savoir ce qu'il perd.
    for (const code of [
      "consultation_seule",
      "entrepot_inactif",
      "session_d_un_autre",
      "session_personnelle_ouverte",
      "stock_insuffisant",
      "not_own_sale",
      "not_found",
      "reserve_au_proprietaire",
      "entrepot_principal",
      "session_ouverte",
      "transfert_en_route",
      "inventaire_en_cours",
      "seul_entrepot_actif",
      "stock_restant",
      "lot_perime",
      "lot_insuffisant",
      "date_peremption_requise",
      "date_peremption_passee",
    ]) {
      expect(conseilDuRefus(code)).not.toBeNull();
    }
  });

  it("aucun conseil n'invite à réessayer ni à synchroniser", () => {
    // Une opération refusée ne repart jamais : ce qui se refait se RESSAISIT.
    for (const code of CODES_CONSEILLES) {
      const conseil = conseilDuRefus(code)!.toLowerCase();
      expect(conseil).not.toContain("synchronis");
      expect(conseil).not.toContain("réessay");
    }
    for (const code of CODES_DE_RETRAIT) {
      const conseil = conseilDuRefus(code, "product.withdraw")!.toLowerCase();
      expect(conseil).not.toContain("synchronis");
      expect(conseil).not.toContain("réessay");
    }
  });

  it("un code inconnu ne fabrique pas de conseil", () => {
    expect(conseilDuRefus("invalid")).toBeNull();
    expect(conseilDuRefus(null)).toBeNull();
  });
});

describe("le retrait d'un article d'un entrepôt", () => {
  it("parle de l'ARTICLE, pas de l'administration de l'entrepôt", () => {
    // Les mêmes codes, sur un autre acte : le conseil d'administration
    // enverrait au back-office pour un article qu'on retire au terminal.
    for (const code of CODES_DE_RETRAIT) {
      const conseil = conseilDuRefus(code, "product.withdraw");
      expect(conseil).toContain("retirez-le de nouveau");
      expect(conseil).not.toBe(conseilDuRefus("stock_restant"));
    }
  });

  it("chaque cause de refus du serveur a son conseil de retrait", () => {
    const codes = codesDeRetraitDuServeur();
    // Un balayage qui ne trouve rien passerait sans rien démontrer.
    expect(codes.length).toBeGreaterThanOrEqual(9);
    expect([...codes].sort()).toEqual([...CODES_DE_RETRAIT].sort());
  });

  it("un article indisponible dit de le rendre disponible", () => {
    expect(conseilDuRefus("article_indisponible")).toContain("Rendez-le disponible");
  });
});
