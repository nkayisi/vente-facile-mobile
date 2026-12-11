import { readFileSync } from "fs";
import { join } from "path";

import { corpsCorrection, corpsDatation } from "./corps-lots";

/** Les champs que les serializers du serveur déclarent, lus à la source. */
const source = readFileSync(
  join(__dirname, "../../../../../backend/apps/inventory/gestes_lots.py"),
  "utf8"
);

describe("le corps de « Renseigner les dates »", () => {
  it("porte les clés du serializer, les quantités en chaînes", () => {
    const corps = corpsDatation(
      { produitId: "p1", variantId: null, entrepotId: "w1" },
      [{ peremption: "2027-03-31", quantite: 12.5, numero: " L-1 " }, { peremption: "2027-04-30", quantite: 3 }]
    );
    expect(corps).toEqual({
      product: "p1",
      warehouse: "w1",
      lignes: [
        { expiry_date: "2027-03-31", quantity: "12.5", batch_number: "L-1" },
        { expiry_date: "2027-04-30", quantity: "3" },
      ],
    });
    for (const cle of ["product", "warehouse", "expiry_date", "quantity", "batch_number"]) {
      expect(source).toContain(`${cle} = serializers.`);
    }
    expect(source).toContain("lignes = LigneDatationSerializer(many=True)");
  });

  it("ne quantise pas au-delà du millième", () => {
    const corps = corpsDatation({ produitId: "p", variantId: "v", entrepotId: "w" }, [
      { peremption: "2027-01-01", quantite: 0.1 + 0.2 },
    ]) as { variant: string; lignes: { quantity: string }[] };
    expect(corps.variant).toBe("v");
    expect(corps.lignes[0]!.quantity).toBe("0.3");
  });
});

describe("le corps d'une correction", () => {
  it("n'envoie que ce qui change, et une date nulle veut dire « sans date »", () => {
    expect(corpsCorrection("l1", { numero: "L-2" })).toEqual({ id: "l1", batch_number: "L-2" });
    expect(corpsCorrection("l1", { peremption: null })).toEqual({ id: "l1", expiry_date: null });
    expect(corpsCorrection("l1", { peremption: "2027-01-01", motif: "Faute" })).toEqual({
      id: "l1", expiry_date: "2027-01-01", motif: "Faute",
    });
    expect(source).toContain("motif = serializers.");
  });
});
