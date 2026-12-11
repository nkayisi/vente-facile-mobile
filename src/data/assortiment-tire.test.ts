/**
 * Le signal « table des disponibilités tirée en entier ».
 *
 * Il ne réveille un écran que quand la réponse CHANGE : le tirage écrit dans
 * `sync_state` à chaque page de chaque table, et les écrans qui surveillaient
 * cette table se relisaient des centaines de fois par cycle.
 */
const mockEcouteurs: ((ev: { tableName: string }) => void)[] = [];
let mockEtat: { complet: Date | null; suite: boolean } | undefined;
let mockLectures = 0;

jest.mock("expo-sqlite", () => ({
  addDatabaseChangeListener: (rappel: (ev: { tableName: string }) => void) => {
    mockEcouteurs.push(rappel);
    return { remove: () => {} };
  },
}));

jest.mock("@/db/client", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: async () => {
          mockLectures += 1;
          return mockEtat ? [mockEtat] : [];
        },
      }),
    }),
  },
}));

jest.mock("@/db/schema", () => ({
  syncState: { lastFullSyncAt: "c", hasMore: "h", table: "t" },
}));
jest.mock("drizzle-orm", () => ({ eq: () => ({}) }));
jest.mock("./assortiment-regles", () => ({
  estTiree: (e: { complet: Date | null; suite: boolean } | null) =>
    Boolean(e && e.complet && !e.suite),
}));

import { act, create } from "react-test-renderer";
import { createElement } from "react";

import { oublierAssortimentTire, useAssortimentTire } from "./assortiment-tire";

const vus: (boolean | null)[] = [];
const racines: ReturnType<typeof create>[] = [];
function Sonde() {
  vus.push(useAssortimentTire());
  return null;
}

const attendre = () => new Promise((r) => setTimeout(r, 0));

async function monter() {
  await act(async () => {
    racines.push(create(createElement(Sonde)));
    await attendre();
  });
}

// ⚠ Une sonde restée montée garde un abonné, et masquerait le cas d'une purge
// faite écrans démontés : on les démonte toutes entre deux tests.
afterEach(async () => {
  await act(async () => {
    for (const r of racines.splice(0)) r.unmount();
  });
});

async function ecrire(table: string) {
  await act(async () => {
    for (const e of mockEcouteurs) e({ tableName: table });
    await attendre();
  });
}

describe("le signal « table tirée »", () => {
  it("lit la valeur au premier abonné, puis ne réveille que si elle CHANGE", async () => {
    mockEtat = { complet: null, suite: true };
    await monter();
    expect(vus[vus.length - 1]).toBe(false);
    const rendus = vus.length;

    // Une page tirée d'une autre table : la valeur ne bouge pas, aucun rendu.
    await ecrire("sync_state");
    expect(vus.length).toBe(rendus);

    // Une table qui n'est pas `sync_state` : rien n'est relu.
    const lectures = mockLectures;
    await ecrire("products");
    expect(mockLectures).toBe(lectures);

    // La table vient d'être tirée en entier : un réveil.
    mockEtat = { complet: new Date(), suite: false };
    await ecrire("sync_state");
    expect(vus[vus.length - 1]).toBe(true);
    expect(vus.length).toBe(rendus + 1);
  });

  it("repart de zéro après une purge, que la troncature n'annonce pas", async () => {
    // Écran ouvert, table tirée.
    mockEtat = { complet: new Date(), suite: false };
    await monter();
    expect(vus[vus.length - 1]).toBe(true);

    // Déconnexion : les écrans se démontent, puis la purge vide `sync_state`
    // par troncature, sans qu'aucun crochet ne parte.
    await act(async () => {
      for (const r of racines.splice(0)) r.unmount();
    });
    mockEtat = undefined;
    oublierAssortimentTire();

    // Le compte suivant ouvre un écran : il doit lire la base, pas la valeur
    // du compte précédent.
    await monter();
    expect(vus[vus.length - 1]).toBe(false);
  });
});
