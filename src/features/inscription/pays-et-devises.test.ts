import { SUPPORTED_COUNTRIES, SUPPORTED_CURRENCIES } from "@vente-facile/core";

import { deviseApresChangementDePays, devisesDuPays } from "./pays-et-devises";

const codes = (pays: string) => devisesDuPays(pays).map((c) => c.code);

describe("les devises d'un pays", () => {
  it("la RDC en propose deux, le franc congolais puis le dollar", () => {
    expect(codes("RDC")).toEqual(["CDF", "USD"]);
  });

  it("un autre pays propose la sienne", () => {
    expect(codes("Cameroun")).toEqual(["XAF"]);
    expect(codes("Sénégal")).toEqual(["XOF"]);
    expect(codes("France")).toEqual(["EUR"]);
  });

  it("chaque pays de la liste propose au moins une devise connue", () => {
    for (const p of SUPPORTED_COUNTRIES) expect(codes(p.value).length).toBeGreaterThan(0);
  });

  it("un pays inconnu offre toutes les devises plutôt qu'un sélecteur vide", () => {
    expect(devisesDuPays("Atlantide")).toHaveLength(SUPPORTED_CURRENCIES.length);
  });
});

describe("changer de pays", () => {
  it("garde la devise que le nouveau pays emploie", () => {
    expect(deviseApresChangementDePays("USD", "RDC")).toBe("USD");
  });

  it("efface celle qu'il n'emploie pas, sans en choisir une autre", () => {
    expect(deviseApresChangementDePays("CDF", "Cameroun")).toBe("");
    expect(deviseApresChangementDePays("XAF", "RDC")).toBe("");
  });

  it("ne choisit jamais à la place du marchand, même pour un pays à une seule devise", () => {
    expect(deviseApresChangementDePays("", "Cameroun")).toBe("");
  });
});
