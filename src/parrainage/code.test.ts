/**
 * La forme d'un code de parrainage : le miroir du serveur, et l'isolation du
 * module.
 *
 * ⚠ Le serveur vit dans le MÊME dépôt : on LIT `codes.py` au lieu de recopier
 * ses valeurs. Une liste recopiée à la main est ce qui laisse dériver deux
 * surfaces sans que rien ne le signale. Un fichier introuvable fait ÉCHOUER le
 * test : il ne le fait jamais passer.
 */
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative, resolve } from "path";

import { ALPHABET, CORRESPONDANCES, TAILLE_GENEREE, TAILLE_MAX, TAILLE_MIN, affichage, cle } from "./code";

const CODES_PY = resolve(__dirname, "../../../../backend/apps/partners/codes.py");

function serveur(): string {
  return readFileSync(CODES_PY, "utf8");
}

function valeurPython(nom: string): string {
  const m = serveur().match(new RegExp(`^${nom}\\s*=\\s*(.+)$`, "m"));
  if (!m) throw new Error(`${nom} introuvable dans ${CODES_PY}`);
  return m[1]!.trim().replace(/^'|'$/g, "");
}

describe("le code de parrainage suit le serveur", () => {
  it("même alphabet, mêmes bornes", () => {
    expect(ALPHABET).toBe(valeurPython("ALPHABET"));
    expect(String(TAILLE_GENEREE)).toBe(valeurPython("TAILLE_GENEREE"));
    expect(String(TAILLE_MIN)).toBe(valeurPython("TAILLE_MIN"));
    expect(String(TAILLE_MAX)).toBe(valeurPython("TAILLE_MAX"));
  });

  it("mêmes correspondances", () => {
    const brut = serveur().match(/^CORRESPONDANCES\s*=\s*\{([^}]*)\}/m)?.[1] ?? "";
    const paires = [...brut.matchAll(/'(\w)'\s*:\s*'(\w)'/g)].map(([, a, b]) => [a, b]);
    expect(paires.length).toBeGreaterThan(0);
    expect(Object.fromEntries(paires)).toEqual(CORRESPONDANCES);
  });

  it("une saisie à l'oral se ramène à une seule clé", () => {
    expect(affichage(" awa-2026 ")).toBe("AWA2026");
    expect(cle("jean limete")).toBe(cle("JEAN-1IMETE"));
    expect(cle("OL")).toBe("01");
  });
});

describe("le module de parrainage est isolé", () => {
  /** Les seuls fichiers, hors du module, qui ont le droit de l'importer. */
  const PERMIS = new Set(["app/(auth)/inscription/etablissement.tsx"]);

  function fichiers(dossier: string): string[] {
    return readdirSync(dossier).flatMap((nom) => {
      const chemin = join(dossier, nom);
      if (statSync(chemin).isDirectory()) return fichiers(chemin);
      return /\.tsx?$/.test(nom) ? [chemin] : [];
    });
  }

  it("rien d'autre n'importe `@/parrainage`", () => {
    const racine = resolve(__dirname, "..");
    const tous = fichiers(racine);
    expect(tous.length).toBeGreaterThan(200);
    const fautifs = tous
      .map((f) => relative(racine, f))
      .filter((f) => !f.startsWith("parrainage/") && !PERMIS.has(f))
      .filter((f) => /from\s+["']@\/parrainage/.test(readFileSync(join(racine, f), "utf8")));
    expect(fautifs).toEqual([]);
  });
});
