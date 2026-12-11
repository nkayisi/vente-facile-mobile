/**
 * La marque d'un acte : le terminal appliquait-il la règle de disponibilité
 * quand il l'a fait ?
 *
 * Le serveur TOLÈRE un acte non marqué (il rend ses articles disponibles) et
 * refuse un acte marqué qui viserait un article indisponible. La marque doit
 * donc dire la vérité : vraie seulement une fois la table tirée en entier,
 * moment à partir duquel le comptoir et les saisies appliquent la règle.
 */
const mockInseres: Record<string, unknown>[] = [];
let mockTiree = false;
let mockLotsTires = false;

jest.mock("@/data/assortiment-tire", () => ({
  assortimentTire: jest.fn(async () => mockTiree),
}));

jest.mock("@/data/lots-tires", () => ({
  lotsTires: jest.fn(async () => mockLotsTires),
}));

jest.mock("@/db/client", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: async () => [mockInseres[mockInseres.length - 1]],
        orderBy: () => ({ limit: async () => [] }),
      }),
    }),
    insert: () => ({
      values: (ligne: Record<string, unknown>) => {
        mockInseres.push(ligne);
        return { onConflictDoNothing: async () => undefined };
      },
    }),
  },
}));

jest.mock("@/db/schema", () => ({
  outboxOperations: { id: "id", seq: "seq", state: "state" },
}));

jest.mock("drizzle-orm", () => ({
  and: () => ({}), asc: () => ({}), desc: () => ({}), eq: () => ({}), gt: () => ({}),
  inArray: () => ({}), isNull: () => ({}), lte: () => ({}), or: () => ({}), sql: () => ({}),
}));

import { enqueue } from "./outbox";

beforeEach(() => {
  mockInseres.length = 0;
});

describe("la marque posée à la mise en file", () => {
  it("est FAUSSE tant que la table des disponibilités n'est pas tirée en entier", async () => {
    mockTiree = false;
    await enqueue("op-1", "sale.create", {});
    expect(mockInseres[0]?.regleAssortiment).toBe(false);
  });

  it("est VRAIE une fois la table tirée", async () => {
    mockTiree = true;
    await enqueue("op-2", "sale.create", {});
    expect(mockInseres[0]?.regleAssortiment).toBe(true);
  });
});

describe("la marque de péremption", () => {
  it("suit les LOTS, pas les disponibilités", async () => {
    mockTiree = true;
    mockLotsTires = false;
    await enqueue("op-3", "sale.create", {});
    expect(mockInseres[0]?.regleAssortiment).toBe(true);
    expect(mockInseres[0]?.reglePeremption).toBe(false);
  });

  it("est VRAIE une fois les lots tirés", async () => {
    mockLotsTires = true;
    await enqueue("op-4", "stock_movement.create", {});
    expect(mockInseres[0]?.reglePeremption).toBe(true);
  });
});
