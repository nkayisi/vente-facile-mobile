/**
 * `Text` pose le corps de l'échelle, et plus celui des `rem` de NativeWind.
 *
 * Le défaut corrigé ne se voyait qu'à l'écran : la classe `text-base` était
 * convertie sur une base de 14 au lieu de 16, et tout le texte sortait à 87,5 %
 * de la taille prévue. Ce test prouve la STRUCTURE (le corps posé en style, la
 * classe retirée, l'écran lu) ; la lisibilité se juge sur un terminal.
 */
import { Dimensions, StyleSheet, Text as RNText } from "react-native";
import { act, create } from "react-test-renderer";

import { Text } from "./text";

function ecran(largeur: number, hauteur: number, fontScale = 1) {
  jest
    .spyOn(Dimensions, "get")
    .mockReturnValue({ width: largeur, height: hauteur, scale: 1, fontScale });
}

function rendu(element: React.ReactElement) {
  let r!: ReturnType<typeof create>;
  act(() => {
    r = create(element);
  });
  const noeud = r.root.findByType(RNText);
  return {
    style: StyleSheet.flatten(noeud.props.style) ?? {},
    classes: String(noeud.props.className ?? ""),
    systeme: noeud.props.allowFontScaling as boolean | undefined,
  };
}

afterEach(() => jest.restoreAllMocks());

describe("Text et l'échelle", () => {
  it("un téléphone a le corps standard : 16 pour le texte, 12 pour une légende", () => {
    ecran(393, 852);
    expect(rendu(<Text>Bonjour</Text>).style).toMatchObject({ fontSize: 16, lineHeight: 24 });
    expect(rendu(<Text variant="caption">Aide</Text>).style).toMatchObject({
      fontSize: 12,
      lineHeight: 16,
    });
  });

  it("un terminal de caisse grandit tout le texte", () => {
    // rk3568 : 1 920 × 1 080 en densité 1.
    ecran(1920, 1080);
    expect(rendu(<Text>Bonjour</Text>).style).toMatchObject({ fontSize: 20, lineHeight: 30 });
  });

  it("tourner l'écran ne change pas le corps", () => {
    ecran(800, 1280);
    const portrait = rendu(<Text>Bonjour</Text>).style.fontSize;
    ecran(1280, 800);
    expect(rendu(<Text>Bonjour</Text>).style.fontSize).toBe(portrait);
  });

  it("retire la classe de taille : NativeWind ne doit plus poser son corps en rem", () => {
    ecran(393, 852);
    const { classes } = rendu(<Text variant="label">Libellé</Text>);
    expect(classes).not.toMatch(/\btext-(xs|sm|base|lg|xl|\dxl)\b/);
    expect(classes).toMatch(/\bfont-sans-medium\b/);
  });

  it("une taille passée par l'appelant passe aussi par l'échelle", () => {
    ecran(393, 852);
    expect(rendu(<Text className="text-2xl">84 $</Text>).style.fontSize).toBe(24);
  });

  it("le style de l'appelant l'emporte sur celui de l'échelle", () => {
    ecran(393, 852);
    expect(rendu(<Text style={{ lineHeight: 30 }}>Bonjour</Text>).style.lineHeight).toBe(30);
  });

  it("la police du système grandit le corps ET l'interligne ensemble, plafonnés à 1,3", () => {
    // Android plafonnait le corps (`maxFontSizeMultiplier`) mais laissait
    // l'interligne suivre le réglage jusqu'à 2,0 : des lignes espacées comme
    // un double interligne, et des bandeaux qui recouvraient les images.
    ecran(393, 852, 2);
    const r = rendu(<Text>Bonjour</Text>);
    expect(r.style).toMatchObject({ fontSize: Math.round(16 * 1.3), lineHeight: Math.round(24 * 1.3) });
    expect(r.systeme).toBe(false);
  });

  it("à 1,3 et à 2,0, le texte est le MÊME : le plafond tient", () => {
    ecran(393, 852, 1.3);
    const a = rendu(<Text>Bonjour</Text>).style;
    ecran(393, 852, 2);
    expect(rendu(<Text>Bonjour</Text>).style).toMatchObject({ fontSize: a.fontSize, lineHeight: a.lineHeight });
  });

  it("un libellé qui coupe lui-même le réglage n'est pas multiplié une seconde fois", () => {
    ecran(393, 852, 2);
    expect(rendu(<Text allowFontScaling={false}>Accueil</Text>).style.fontSize).toBe(16);
  });
});
