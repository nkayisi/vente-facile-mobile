/**
 * Chaque primitive qu'on touche rend une zone d'au moins une cible entière.
 *
 * Le défaut que ce test garde ne lève rien et ne se voit pas à la relecture :
 * une classe `h-11` qui sortait à 38,5 points, ou un `hitSlop` posé par défaut
 * qui faisait chevaucher deux rangées. Il prouve la STRUCTURE (la hauteur
 * posée, l'absence de débord) ; la sensation sous le doigt se juge sur un
 * terminal.
 */
import { Dimensions, StyleSheet } from "react-native";
import { act, create } from "react-test-renderer";

import { Button, IconButton } from "./button";
import { CaseACocher, Checkbox } from "./checkbox";
import { Chip, BoutonFiltres } from "./chip";
import { cibles } from "./cibles";
import { DataRow } from "./data-list";
import { ListItem } from "./list-item";
import { Segmented } from "./segmented";
import { Switch } from "./switch";
import { facteurTexte } from "./typographie";

// `jest.mock` est remonté au-dessus des imports par babel-jest : l'écrire ici
// garde les imports en tête sans changer l'ordre réel.
jest.mock("./theme", () => {
  const couleurs = new Proxy({}, { get: () => "#000000" });
  return {
    useTheme: () => ({ colors: couleurs, scheme: "light" }),
    useColor: () => "#000000",
  };
});

interface Zone {
  hauteur: number;
  largeur: number | undefined;
  hitSlop: { top?: number; bottom?: number; left?: number; right?: number } | number | undefined;
}

function ecran(largeur: number, hauteur: number) {
  jest
    .spyOn(Dimensions, "get")
    .mockReturnValue({ width: largeur, height: hauteur, scale: 1, fontScale: 1 });
}

/** Les zones touchables d'un élément rendu : leur hauteur posée et leur débord. */
function zones(element: React.ReactElement): Zone[] {
  let r!: ReturnType<typeof create>;
  act(() => {
    r = create(element);
  });
  // ⚠ PAS `findAllByType(Pressable)` : NativeWind enveloppe le composant de
  // React Native, et le type importé ici n'est pas celui que l'arbre porte. On
  // reconnaît une zone touchable à la rétention que `ui/pressable.tsx` pose
  // toujours, et on garde la plus profonde (celle qui reçoit le style final).
  const estZone = (n: { props: Record<string, unknown> }) =>
    n.props.pressRetentionOffset !== undefined && typeof n.props.onPress === "function";
  const profondes = r.root.findAll(estZone).filter((n) => n.findAll(estZone).length === 1);
  type Boite = { height?: number; minHeight?: number; width?: number; minWidth?: number };
  const boite = (style: unknown) => (StyleSheet.flatten(style as never) ?? {}) as Boite;
  return profondes.map((n) => {
    const s = boite(n.props.style);
    // Une rangée pose sa hauteur sur son CONTENU (la vue qu'elle enveloppe),
    // et la zone touchée en prend la hauteur. On lit la PREMIÈRE boîte dimensionnée
    // dans l'ordre de l'arbre, c'est-à-dire la plus extérieure : une icône de
    // 36 points posée plus loin dans la rangée ne dit rien de la rangée.
    const dimensionnee = (e: typeof n) => {
      const b = boite(e.props.style);
      return b.minHeight !== undefined || b.height !== undefined;
    };
    const premier = n.findAll(dimensionnee)[0];
    const enfant = premier ? boite(premier.props.style) : {};
    return {
      hauteur: Math.max(s.height ?? 0, s.minHeight ?? 0, enfant.height ?? 0, enfant.minHeight ?? 0),
      largeur: s.width ?? s.minWidth,
      hitSlop: n.props.hitSlop,
    };
  });
}

/** La hauteur TOUCHÉE : la boîte, plus son débord vertical s'il y en a un. */
function hauteurTouchee(z: Zone): number {
  const d = z.hitSlop;
  if (typeof d === "number") return z.hauteur + 2 * d;
  return z.hauteur + (d?.top ?? 0) + (d?.bottom ?? 0);
}

function sansDebordLateral(z: Zone): boolean {
  const d = z.hitSlop;
  if (d === undefined) return true;
  if (typeof d === "number") return d === 0;
  return (d.left ?? 0) === 0 && (d.right ?? 0) === 0;
}

afterEach(() => jest.restoreAllMocks());

const ECRANS: [string, number, number][] = [
  ["un téléphone", 393, 852],
  ["le terminal de caisse (1 920 × 1 080, densité 1)", 1920, 1080],
];

const PRIMITIVES: [string, () => React.ReactElement][] = [
  ["un bouton", () => <Button onPress={() => {}}>Valider</Button>],
  ["un petit bouton", () => <Button size="sm" onPress={() => {}}>Filtrer</Button>],
  ["un bouton d'icône", () => <IconButton name="Download" label="Exporter" onPress={() => {}} />],
  ["une puce", () => <Chip label="Ventes" onPress={() => {}} />],
  ["le bouton de filtres", () => <BoutonFiltres actifs={2} onPress={() => {}} />],
  ["une rangée de liste", () => <ListItem title="Synchronisation" onPress={() => {}} />],
  ["une rangée de données", () => <DataRow principal="VT-0001" onPress={() => {}} />],
  [
    "un sélecteur segmenté",
    () => (
      <Segmented
        options={[
          { valeur: "a", label: "Jour" },
          { valeur: "b", label: "Mois" },
        ]}
        valeur="a"
        onChange={() => {}}
      />
    ),
  ],
  ["une case à cocher", () => <Checkbox coche={false} onBasculer={() => {}} label="Accepter" />],
  ["un interrupteur", () => <Switch valeur={false} onChange={() => {}} label="Sons" />],
];

describe.each(ECRANS)("sur %s", (_nom, largeur, hauteur) => {
  const c = cibles(facteurTexte(Math.min(largeur, hauteur)));

  it.each(PRIMITIVES)("%s touche au moins une cible entière, sans déborder sur ses voisins", (_p, fabrique) => {
    ecran(largeur, hauteur);
    const trouvees = zones(fabrique());
    expect(trouvees.length).toBeGreaterThan(0);
    for (const z of trouvees) {
      expect(hauteurTouchee(z)).toBeGreaterThanOrEqual(c.min);
      expect(sansDebordLateral(z)).toBe(true);
    }
  });

  it("un bouton de comptoir touche la cible du comptoir", () => {
    ecran(largeur, hauteur);
    const [z] = zones(<Button size="pos" onPress={() => {}}>Encaisser</Button>);
    expect(z.hauteur).toBeGreaterThanOrEqual(c.pos);
  });

  it("un bouton d'icône est un carré entier", () => {
    ecran(largeur, hauteur);
    const [z] = zones(<IconButton name="Download" label="Exporter" onPress={() => {}} />);
    expect(z.largeur).toBeGreaterThanOrEqual(c.min);
  });

  it("une rangée pleine ne porte aucun débord : la boîte EST la zone touchée", () => {
    ecran(largeur, hauteur);
    for (const element of [
      <ListItem key="l" title="Synchronisation" onPress={() => {}} />,
      <DataRow key="d" principal="VT-0001" onPress={() => {}} />,
      <Button key="b" onPress={() => {}}>Valider</Button>,
    ]) {
      for (const z of zones(element)) {
        const d = z.hitSlop;
        expect(d === undefined || d === 0).toBe(true);
      }
    }
  });
});

describe("la case dessinée", () => {
  it("grandit avec le texte : elle n'est pas un repère de vingt points perdu sur un terminal", () => {
    ecran(1920, 1080);
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<CaseACocher coche />);
    });
    const style = StyleSheet.flatten(r.root.findAll((n) => n.props.style?.width !== undefined)[0]?.props.style);
    expect(style?.width).toBeGreaterThan(20);
  });
});
