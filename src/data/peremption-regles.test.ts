import { bornesPeremption, etatDuLot, etiquetteDuLot, fenetreValable, jourDuLot } from "./peremption-regles";

/** Ce que le tirage range pour « 2026-12-31 » : minuit UTC de ce jour. */
const tire = (iso: string) => new Date(`${iso}T00:00:00Z`);
/** Un instant LOCAL du marchand. */
const local = (a: number, m: number, j: number, h = 12) => new Date(a, m - 1, j, h, 0, 0);

describe("la date d'un lot tiré", () => {
  it("se lit comme le JOUR rangé, sans décalage de fuseau", () => {
    expect(jourDuLot(tire("2026-12-31"))).toBe("2026-12-31");
    expect(jourDuLot(null)).toBeNull();
  });
});

describe("l'état d'un lot", () => {
  const aujourdhui = local(2026, 12, 9);

  it("un lot daté d'aujourd'hui n'est pas périmé, il l'est le lendemain", () => {
    expect(etatDuLot(tire("2026-12-09"), aujourdhui, 30)).toBe("bientot");
    expect(etatDuLot(tire("2026-12-08"), aujourdhui, 30)).toBe("perime");
  });

  it("suit la fenêtre de l'établissement", () => {
    expect(etatDuLot(tire("2026-12-19"), aujourdhui, 5)).toBe("ok");
    expect(etatDuLot(tire("2026-12-19"), aujourdhui, 30)).toBe("bientot");
  });

  it("à une heure du matin, la date d'hier est déjà périmée et celle du jour non", () => {
    const uneHeure = local(2026, 12, 9, 1);
    expect(etatDuLot(tire("2026-12-09"), uneHeure, 30)).toBe("bientot");
    expect(etatDuLot(tire("2026-12-08"), uneHeure, 30)).toBe("perime");
  });

  it("sans date, il le dit", () => {
    expect(etatDuLot(null, aujourdhui, 30)).toBe("sans_date");
  });
});

describe("les bornes SQL", () => {
  it("partent de minuit UTC du jour LOCAL, et la fenêtre en jours", () => {
    const { aujourdhui, finFenetre } = bornesPeremption(local(2026, 12, 9, 23), 10);
    expect(aujourdhui).toBe(tire("2026-12-09").getTime());
    expect(finFenetre).toBe(tire("2026-12-19").getTime());
  });
});

describe("la fenêtre lue en base", () => {
  it("retombe sur 30 quand elle est absente ou absurde, et se borne à 365", () => {
    expect(fenetreValable(null)).toBe(30);
    expect(fenetreValable(0)).toBe(30);
    expect(fenetreValable(7)).toBe(7);
    expect(fenetreValable(900)).toBe(365);
  });
});

describe("l'étiquette courte d'un lot", () => {
  it("ne porte jamais un nombre qu'une ligne étroite couperait", () => {
    expect(etiquetteDuLot(null)).toBe("Sans date");
    expect(etiquetteDuLot(-105)).toBe("Périmé");
    expect(etiquetteDuLot(0)).toBe("Aujourd'hui");
    expect(etiquetteDuLot(1)).toBe("Demain");
    expect(etiquetteDuLot(21)).toBe("Dans 21 j");
  });
});
