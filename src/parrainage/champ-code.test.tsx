/**
 * Le champ du code, au terminal : en majuscules à chaque frappe, et sans les
 * suggestions qui font doubler des caractères sur Android.
 *
 * ⚠ CE TEST PROUVE LE BRANCHEMENT, pas le clavier : le doublement de caractères
 * ne se voit que sur un vrai Android. Il garantit que les deux protections sont
 * posées, sur la bonne pièce.
 */
import { Platform, TextInput } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("./api", () => ({
  etatDuParrainage: () => Promise.resolve({ actif: true, saisie_ouverte: true }),
  verifierCode: () => Promise.resolve({ valide: true, titulaire: "Awa K." }),
}));

// `@/ui` tire le thème, qui ouvre la base locale au chargement.
jest.mock("@/ui", () => {
  const React = jest.requireActual("react");
  const { TextInput, View } = jest.requireActual("react-native");
  return {
    FormField: ({ children }: { children: unknown }) => React.createElement(View, null, children),
    Input: (props: Record<string, unknown>) => React.createElement(TextInput, props),
  };
});

import { ChampCodeParrainage } from "./champ-code";

async function monter(onChange = jest.fn()) {
  let rendu!: ReactTestRenderer;
  await act(async () => {
    rendu = create(<ChampCodeParrainage valeur="" onChange={onChange} />);
  });
  return { champ: rendu.root.findByType(TextInput), onChange };
}

describe("le champ du code au terminal", () => {
  const plateforme = Platform.OS;
  afterEach(() => {
    Platform.OS = plateforme;
  });

  it("met le code en majuscules à chaque frappe, sans séparateur", async () => {
    const { champ, onChange } = await monter();
    act(() => champ.props.onChangeText("awa-2026"));
    expect(onChange).toHaveBeenLastCalledWith("AWA2026");
  });

  it("borne le code après l'avoir nettoyé", async () => {
    const { champ, onChange } = await monter();
    act(() => champ.props.onChangeText("jean - limete kin"));
    expect(onChange).toHaveBeenLastCalledWith("JEANLIMETEKI");
  });

  it("coupe les suggestions du clavier sur Android", async () => {
    Platform.OS = "android";
    const { champ } = await monter();
    expect(champ.props.keyboardType).toBe("visible-password");
    expect(champ.props.autoCorrect).toBe(false);
    expect(champ.props.autoCapitalize).toBe("characters");
  });

  it("garde le clavier ordinaire sur iOS", async () => {
    Platform.OS = "ios";
    const { champ } = await monter();
    expect(champ.props.keyboardType).toBe("default");
  });
});
