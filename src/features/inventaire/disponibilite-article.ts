/**
 * La disponibilité d'UN article, entrepôt par entrepôt : la section
 * « Disponibilité » de sa fiche.
 *
 * Trois sources, dans cet ordre de priorité :
 * 1. le dernier geste ENCORE EN FILE sur la paire (il dit ce que le serveur
 *    écrira, et le tirage ne l'a pas encore descendu) ;
 * 2. la table tirée (`product_availabilities`) ;
 * 3. rien : pas disponible.
 *
 * Le retrait est fermé tant que la paire porte du stock ou du réservé : le
 * serveur le refuserait (décision 9). Les deux autres causes de refus
 * (transfert en route, inventaire en cours) ne se lisent qu'au serveur, et
 * « Opérations à corriger » les nomme.
 *
 * Module PUR : il s'éprouve sans base.
 */
import type { EtatEnvoi } from "@/sync/outbox";

import type { CorpsRendreDisponible } from "./disponibilite-en-file";

/** Le corps d'un acte `product.withdraw`. */
export interface CorpsRetirer {
  product: string;
  warehouse: string;
}

export interface ActeEnFile<T> {
  id: string;
  payload: T;
  occurredAt: Date;
  envoi: EtatEnvoi;
}

export interface GesteEnFile {
  sens: "ajout" | "retrait";
  envoi: EtatEnvoi;
}

/** Le DERNIER geste en file de cet article, entrepôt par entrepôt. */
export function gestesDeLArticle(
  produit: string,
  ajouts: readonly ActeEnFile<CorpsRendreDisponible>[],
  retraits: readonly ActeEnFile<CorpsRetirer>[]
): Map<string, GesteEnFile> {
  const tous: { quand: number; entrepot: string; geste: GesteEnFile }[] = [];
  for (const a of ajouts) {
    if (a.payload?.product !== produit || !Array.isArray(a.payload.warehouses)) continue;
    for (const w of a.payload.warehouses) {
      tous.push({ quand: a.occurredAt.getTime(), entrepot: w, geste: { sens: "ajout", envoi: a.envoi } });
    }
  }
  for (const r of retraits) {
    if (r.payload?.product !== produit) continue;
    tous.push({
      quand: r.occurredAt.getTime(),
      entrepot: r.payload.warehouse,
      geste: { sens: "retrait", envoi: r.envoi },
    });
  }
  // Tri STABLE : à instant égal, l'ordre du journal (ajouts puis retraits
  // lus par sens) n'a pas à décider, mais il ne doit pas osciller.
  tous.sort((x, y) => x.quand - y.quand);
  const par = new Map<string, GesteEnFile>();
  for (const t of tous) par.set(t.entrepot, t.geste);
  return par;
}

export interface LigneDisponibilite {
  id: string;
  nom: string;
  actif: boolean;
  /** Disponible, gestes en file compris. */
  disponible: boolean;
  /** Le sens du geste qui attend son envoi, ou `null`. */
  enFile: "ajout" | "retrait" | null;
  envoi: EtatEnvoi | null;
  /** L'auteur peut-il rendre disponible ou retirer ici ? */
  gerable: boolean;
  /** Pourquoi le retrait est fermé, ou `null`. */
  motifRetrait: string | null;
}

export function lignesDisponibilite({
  entrepots,
  disponibles,
  stocks,
  gestes,
  gerables,
}: {
  entrepots: readonly { id: string; nom: string; actif?: boolean }[];
  disponibles: ReadonlySet<string>;
  /** Le stock et le réservé de l'article, sommés par entrepôt. */
  stocks: ReadonlyMap<string, { quantite: number; reserve: number }>;
  gestes: ReadonlyMap<string, GesteEnFile>;
  gerables: ReadonlySet<string>;
}): LigneDisponibilite[] {
  return entrepots.map((e) => {
    const geste = gestes.get(e.id) ?? null;
    const disponible = geste ? geste.sens === "ajout" : disponibles.has(e.id);
    const stock = stocks.get(e.id);
    const motifRetrait =
      stock && stock.quantite !== 0
        ? "Stock restant"
        : stock && stock.reserve !== 0
          ? "Stock réservé"
          : null;
    return {
      id: e.id,
      nom: e.nom,
      actif: e.actif !== false,
      disponible,
      enFile: geste?.sens ?? null,
      envoi: geste?.envoi ?? null,
      gerable: gerables.has(e.id),
      motifRetrait: disponible ? motifRetrait : null,
    };
  });
}

/** Les gestes encore en file sur UN entrepôt, article par article. */
export interface GestesDeLEntrepot {
  /** Les articles dont le DERNIER geste est un ajout. */
  ajoutes: string[];
  /** Les articles dont le DERNIER geste est un retrait. */
  retires: string[];
  /** Pour chaque article de `ajoutes`, l'acte d'ajout dont une saisie dépend. */
  acteDAjout: Map<string, string>;
  /** Les articles portant au moins un retrait en file, quel qu'en soit l'ordre. */
  avecRetrait: Set<string>;
}

/**
 * Les gestes en file sur UN entrepôt, article par article, le dernier
 * l'emportant : ce qu'un geste rend disponible, ce qu'un geste retire.
 *
 * C'est l'UNIQUE lecture du journal des disponibilités : la liste des
 * articles d'un entrepôt, les recherches des saisies, le bandeau « Rendre
 * disponible ici » et le comptoir en tirent chacun ce qu'il lui faut. Écrite
 * deux fois, l'une avait oublié les retraits.
 */
export function gestesDeLEntrepot(
  entrepot: string,
  ajouts: readonly ActeEnFile<CorpsRendreDisponible>[],
  retraits: readonly ActeEnFile<CorpsRetirer>[]
): GestesDeLEntrepot {
  const tous: { quand: number; produit: string; sens: "ajout" | "retrait"; acte: string }[] = [];
  for (const a of ajouts) {
    if (Array.isArray(a.payload?.warehouses) && a.payload.warehouses.includes(entrepot)) {
      tous.push({ quand: a.occurredAt.getTime(), produit: a.payload.product, sens: "ajout", acte: a.id });
    }
  }
  const avecRetrait = new Set<string>();
  for (const r of retraits) {
    if (r.payload?.warehouse === entrepot) {
      tous.push({ quand: r.occurredAt.getTime(), produit: r.payload.product, sens: "retrait", acte: r.id });
      avecRetrait.add(r.payload.product);
    }
  }
  // Tri STABLE : à instant égal, l'ordre de lecture (ajouts puis retraits)
  // tranche, et il ne doit pas osciller d'une lecture à l'autre.
  tous.sort((x, y) => x.quand - y.quand);
  const dernier = new Map<string, { sens: "ajout" | "retrait"; acte: string }>();
  for (const t of tous) dernier.set(t.produit, { sens: t.sens, acte: t.acte });
  const ajoutes: string[] = [];
  const retires: string[] = [];
  const acteDAjout = new Map<string, string>();
  for (const [produit, { sens, acte }] of dernier) {
    if (sens === "ajout") {
      ajoutes.push(produit);
      acteDAjout.set(produit, acte);
    } else {
      retires.push(produit);
    }
  }
  return { ajoutes, retires, acteDAjout, avecRetrait };
}
