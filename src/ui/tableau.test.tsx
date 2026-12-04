/**
 * Le relief des lignes d'un `Tableau`, et pourquoi il faut l'éprouver au rendu.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LES SOUS-LIGNES DU BILAN SORTAIENT COMME DES LIGNES ORDINAIRES.         │
 * │                                                                          │
 * │ Relevé sur l'émulateur : « Encaissé » et « Dont monnaie rendue », sous   │
 * │ « Ventes », n'étaient ni en retrait ni en sourdine. Le lecteur les lit   │
 * │ alors comme deux entrées de plus, et additionne les mêmes ventes deux    │
 * │ fois. `Tableau` savait rendre le relief `detail` ; la fonction qui le    │
 * │ choisissait ne le rendait jamais. Les tests du module pur et le          │
 * │ type-check étaient verts : seul le rendu pouvait le voir.                │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ CE TEST PROUVE LA STRUCTURE (la classe est posée, et sur la bonne pièce),
 * pas l'apparence : elle se juge à l'œil, sur un terminal.
 */
import { Text as TexteNatif, View } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

import { Tableau, type ColonneTableau } from "./tableau";

interface Ligne {
  cle: string;
  libelle: string;
  montant: string;
  relief?: "detail" | "total" | "grand_total";
  vert?: boolean;
}

const COLONNES: ColonneTableau<Ligne>[] = [
  { cle: "motif", entete: "Motif", largeur: 180, valeur: (l) => l.libelle },
  {
    cle: "montant",
    entete: "USD",
    largeur: 120,
    mesure: true,
    valeur: (l) => l.montant,
    ton: (l) => (l.vert ? "text-success" : null),
  },
];

const LIGNES: Ligne[] = [
  { cle: "v", libelle: "Ventes", montant: "120", vert: true },
  { cle: "e", libelle: "Encaissé", montant: "130", relief: "detail" },
  { cle: "t", libelle: "Total de l'actif", montant: "120", relief: "grand_total" },
];

function rendre(): ReactTestRenderer {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <Tableau colonnes={COLONNES} lignes={LIGNES} cle={(l) => l.cle} accent={(l) => l.relief} />
    );
  });
  return r;
}

/** Le texte natif qui porte exactement `texte`. */
function texte(r: ReactTestRenderer, contenu: string) {
  const trouves = r.root.findAll((n) => n.type === TexteNatif && n.props.children === contenu);
  expect(trouves.length).toBeGreaterThan(0);
  return trouves[0];
}

/** La cellule (`View` à largeur fixe) qui contient ce texte. */
function cellule(r: ReactTestRenderer, contenu: string) {
  let n = texte(r, contenu).parent;
  while (n && !(n.type === View && n.props.style && "width" in n.props.style)) n = n.parent;
  if (!n) throw new Error(`Aucune cellule autour de « ${contenu} »`);
  return n;
}

const classes = (n: { props: { className?: unknown } }) => String(n.props.className ?? "");

describe("le relief d'une ligne", () => {
  it("met une sous-ligne en retrait dans sa première colonne, et en sourdine", () => {
    const r = rendre();
    expect(classes(cellule(r, "Encaissé"))).toContain("pl-4");
    expect(classes(texte(r, "Encaissé"))).toContain("text-muted-foreground");
    // Le retrait ne vaut que pour le libellé : les montants restent alignés.
    expect(classes(cellule(r, "130"))).not.toContain("pl-4");
  });

  it("ne met en retrait aucune ligne ordinaire", () => {
    const r = rendre();
    expect(classes(cellule(r, "Ventes"))).not.toContain("pl-4");
    expect(classes(texte(r, "Ventes"))).not.toContain("text-muted-foreground");
  });

  it("colore une cellule par son ton, sans perdre le relief d'un total", () => {
    const r = rendre();
    const montantsVerts = r.root.findAll(
      (n) => n.type === TexteNatif && classes(n).includes("text-success")
    );
    expect(montantsVerts.map((n) => n.props.children)).toEqual(["120"]);
    // Le total de l'actif porte aussi « 120 », en gras et sans couleur.
    const total = r.root.findAll(
      (n) => n.type === TexteNatif && n.props.children === "120" && classes(n).includes("font-sans-bold")
    );
    expect(total).toHaveLength(1);
    expect(classes(total[0])).not.toContain("text-success");
  });
});
