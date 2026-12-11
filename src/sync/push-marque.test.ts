/**
 * La marque voyage dans l'ENVELOPPE de chaque opération, jamais dans le corps.
 *
 * Le corps est celui du serializer du back-office : y glisser un champ le
 * ferait refuser ou ignorer selon le serializer. Le serveur lit la marque à
 * côté de `occurred_at` (`apps/sync/operations.py`, `_regle_de_l_acte`).
 */
const mockEnvois: { operations: Record<string, unknown>[] }[] = [];

jest.mock("expo-crypto", () => ({ randomUUID: () => "lot-1" }));
jest.mock("@/api/config", () => ({ SYNC_TIMEOUT_MS: 1000 }));
jest.mock("@/api/client", () => ({
  api: {
    post: async (_chemin: string, corps: { operations: Record<string, unknown>[] }) => {
      mockEnvois.push(corps);
      return { results: [] };
    },
  },
}));
jest.mock("./outbox", () => ({
  BATCH_SIZE: 50,
  readyToSend: jest.fn(async (n: number) =>
    n === 1
      ? []
      : [
          {
            id: "marque", kind: "sale.create", seq: 1, dependsOn: "[]",
            occurredAt: new Date("2026-12-09T09:00:00Z"), payload: '{"items":[]}',
            attempts: 0, regleAssortiment: true, reglePeremption: false,
          },
          {
            id: "ancien", kind: "sale.create", seq: 2, dependsOn: "[]",
            occurredAt: new Date("2026-12-09T09:01:00Z"), payload: "{}",
            attempts: 0, regleAssortiment: false, reglePeremption: true,
          },
        ]
  ),
  markInflight: jest.fn(async () => undefined),
  markDone: jest.fn(async () => undefined),
  markQuarantined: jest.fn(async () => undefined),
  markBlocked: jest.fn(async () => undefined),
  scheduleRetry: jest.fn(async () => undefined),
  recoverInflight: jest.fn(async () => 0),
}));
jest.mock("./pull", () => ({
  fetchManifest: async () => ({ tables: [] }),
  pullTable: async () => undefined,
}));

import { pushOnce } from "./push";

describe("l'enveloppe d'une opération", () => {
  it("porte la marque de chaque acte, hors du corps", async () => {
    await pushOnce("d1", { relire: false });
    const [envoi] = mockEnvois;
    expect(envoi?.operations.map((o) => o.regle_assortiment)).toEqual([true, false]);
    // Les deux marques sont indépendantes : chacune dit sa table.
    expect(envoi?.operations.map((o) => o.regle_peremption)).toEqual([false, true]);
    expect(envoi?.operations[0]?.payload).toEqual({ items: [] });
  });
});
