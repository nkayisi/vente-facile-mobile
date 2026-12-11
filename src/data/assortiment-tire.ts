/**
 * « La table des disponibilités a-t-elle été tirée en entier ? », lue en base
 * et suivie par un SIGNAL.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UN ÉCRAN SE RÉVEILLE QUAND LA RÉPONSE CHANGE, PAS À CHAQUE PAGE TIRÉE. │
 * │                                                                          │
 * │ Cette réponse ne s'écrit que dans `sync_state`, et le tirage y écrit à   │
 * │ chaque page de CHAQUE table. Les écrans qui en dépendent surveillaient   │
 * │ donc `sync_state` et se relisaient des centaines de fois par cycle pour  │
 * │ une valeur qui ne bascule qu'une fois. Un écouteur unique relit ici la   │
 * │ seule ligne qui compte, et ne prévient que si la valeur a CHANGÉ : les   │
 * │ écrans la mettent dans leurs `deps` (`useAssortimentTire`) au lieu de    │
 * │ surveiller la table.                                                     │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ LA JUSTESSE NE DÉPEND PAS DU SIGNAL, SEUL LE RÉVEIL EN DÉPEND. Les
 *   lecteurs continuent d'appeler `assortimentTire()` en base, et la marque
 *   d'un acte mis en file (`sync/outbox.ts`) aussi : elle décide d'un refus.
 *
 * ⚠ N'importe pas `@/sync` : la mise en file lit `assortimentTire` d'ici, et
 *   `data/assortiment.ts` importe `@/sync` (le cycle ferait charger un module
 *   à moitié construit).
 */
import { useSyncExternalStore } from "react";
import { eq } from "drizzle-orm";
import { addDatabaseChangeListener } from "expo-sqlite";

import { db } from "@/db/client";
import { syncState } from "@/db/schema";

import { estTiree } from "./assortiment-regles";

export const TABLE_ASSORTIMENT = "product_availabilities";

/** La table a-t-elle été tirée en entier au moins une fois ? Lue en base. */
export async function assortimentTire(): Promise<boolean> {
  const [etat] = await db
    .select({ complet: syncState.lastFullSyncAt, suite: syncState.hasMore })
    .from(syncState)
    .where(eq(syncState.table, TABLE_ASSORTIMENT));
  return estTiree(etat ?? null);
}

/** La dernière valeur lue, ou `null` tant qu'on ne l'a pas lue. */
let connue: boolean | null = null;
let ecoute: { remove: () => void } | null = null;
let enCours = false;
let aRelire = false;
const abonnes = new Set<() => void>();

function notifier() {
  for (const f of abonnes) f();
}

/**
 * Relit la ligne, une lecture à la fois : une écriture arrivée pendant la
 * lecture en demande une autre, sans en lancer une seconde en parallèle.
 */
async function relire(): Promise<void> {
  if (enCours) {
    aRelire = true;
    return;
  }
  enCours = true;
  try {
    do {
      aRelire = false;
      let valeur: boolean;
      try {
        valeur = await assortimentTire();
      } catch {
        // Une lecture ratée ne dit rien de neuf : on garde ce qu'on savait.
        continue;
      }
      if (valeur !== connue) {
        connue = valeur;
        notifier();
      }
    } while (aRelire);
  } finally {
    enCours = false;
  }
}

function surveiller() {
  if (ecoute) return;
  ecoute = addDatabaseChangeListener((ev) => {
    if (ev.tableName === "sync_state") void relire();
  });
}

function sabonner(f: () => void) {
  surveiller();
  abonnes.add(f);
  if (connue === null) void relire();
  return () => {
    abonnes.delete(f);
  };
}

function lire(): boolean | null {
  return connue;
}

/**
 * La réponse, à mettre dans les `deps` d'une lecture qui en dépend ; `null`
 * avant la première lecture.
 */
export function useAssortimentTire(): boolean | null {
  return useSyncExternalStore(sabonner, lire, lire);
}

/**
 * À appeler après une purge de la base. Elle vide `sync_state` par un `DELETE`
 * sans condition, que SQLite fait par TRONCATURE : aucun crochet de mise à jour
 * ne part, et le signal garderait la valeur du compte précédent.
 */
export function oublierAssortimentTire(): void {
  connue = null;
  notifier();
  if (abonnes.size > 0) void relire();
}
