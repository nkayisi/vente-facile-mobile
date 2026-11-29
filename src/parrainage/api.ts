/**
 * Le parrainage vu de l'inscription : sans compte, sans jeton.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ MODULE ÉTEINT, SERVEUR ANCIEN OU PANNE = CHAMP ABSENT.                   │
 * │                                                                          │
 * │ `etat` répond même module éteint (`{ actif: false }`) ; un 404, un délai │
 * │ ou une coupure rendent aussi « fermé ». L'inscription d'un marchand ne   │
 * │ dépend jamais du parrainage, et rien ici ne lève.                        │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
import { ApiError } from "@/api/errors";
import { request } from "@/api/client";

export interface EtatParrainage {
  actif: boolean;
  saisie_ouverte: boolean;
}

export type VerificationCode =
  | { valide: true; titulaire: string }
  | { valide: false; motif: string; message: string };

const DELAI_MS = 4000;
export const FERME: EtatParrainage = { actif: false, saisie_ouverte: false };

export async function etatDuParrainage(): Promise<EtatParrainage> {
  try {
    const corps = await request<Partial<EtatParrainage>>("/partners/etat/", {
      auth: false,
      org: false,
      timeoutMs: DELAI_MS,
    });
    return { actif: corps?.actif === true, saisie_ouverte: corps?.saisie_ouverte === true };
  } catch {
    return FERME;
  }
}

/** `null` : on n'a pas pu vérifier (le serveur jugera à l'envoi). */
export async function verifierCode(code: string): Promise<VerificationCode | null> {
  const saisie = code.trim();
  if (!saisie) return null;
  try {
    const corps = await request<{ valide?: boolean; titulaire?: string; motif?: string; message?: string }>(
      `/partners/codes/${encodeURIComponent(saisie)}/verifier/`,
      { auth: false, org: false, timeoutMs: DELAI_MS }
    );
    if (corps?.valide === true) return { valide: true, titulaire: String(corps.titulaire ?? "") };
    return { valide: false, motif: String(corps?.motif ?? ""), message: String(corps?.message ?? "") };
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) {
      return { valide: false, motif: "trop_de_verifications", message: "Trop de vérifications : réessayez dans une minute." };
    }
    return null;
  }
}
