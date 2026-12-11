/**
 * « Les lots ont-ils été tirés en entier ? », lu en base.
 *
 * C'est la MARQUE d'un acte mis en file (`sync/outbox.ts`) : un acte fait
 * avant que le terminal connaisse ses lots (premier tirage pas fini, binaire
 * antérieur) n'a pas pu appliquer la règle de péremption, et le serveur le
 * tolère (`apps.inventory.peremption.tolerance_peremption`). Lue en BASE à
 * chaque mise en file, jamais dans un cache : elle décide d'un refus.
 *
 * ⚠ N'importe pas `@/sync` : la mise en file l'appelle.
 */
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { syncState } from "@/db/schema";

import { estTiree } from "./assortiment-regles";

export const TABLE_LOTS = "stock_batches";

export async function lotsTires(): Promise<boolean> {
  const [etat] = await db
    .select({ complet: syncState.lastFullSyncAt, suite: syncState.hasMore })
    .from(syncState)
    .where(eq(syncState.table, TABLE_LOTS));
  return estTiree(etat ?? null);
}
