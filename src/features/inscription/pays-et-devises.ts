/**
 * Le pays, puis la devise : à l'inscription d'un établissement, la devise se
 * CHOISIT parmi celles du pays retenu.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE PAYS DÉCIDE DES DEVISES PROPOSÉES, ET AUCUNE N'EST PRÉSÉLECTIONNÉE.   │
 * │                                                                          │
 * │ La devise de l'établissement ne se change plus après la création : le    │
 * │ marchand la désigne lui-même, même quand le pays n'en a qu'une. La RDC   │
 * │ en a deux (le franc congolais et le dollar), les autres pays la leur.    │
 * │ La table est celle du noyau (`SUPPORTED_COUNTRIES[].currencies`) : ce    │
 * │ module ne recopie aucune liste.                                          │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * Miroir de `frontend/lib/inscription/pays-et-devises.ts`, éprouvé sur les
 * mêmes cas. Module pur, testé.
 */
import { SUPPORTED_CURRENCIES, getCountryByValue, type CurrencyOption } from "@vente-facile/core";

/**
 * La devise d'un formulaire d'inscription tant que le marchand ne l'a pas
 * choisie. Un ÉTAT DE SAISIE, jamais la devise d'un montant : rien ne s'affiche
 * avec, et le serveur refuse l'envoi tant qu'elle est vide.
 */
export const AUCUNE_DEVISE = "";

/** Les devises qu'on propose pour un pays, dans l'ordre d'usage du noyau. */
export function devisesDuPays(pays: string): CurrencyOption[] {
  const codes = getCountryByValue(pays)?.currencies ?? [];
  // Un pays inconnu ne doit pas laisser un sélecteur vide : toutes les devises.
  if (!codes.length) return SUPPORTED_CURRENCIES;
  return codes
    .map((code) => SUPPORTED_CURRENCIES.find((c) => c.code === code))
    .filter((c): c is CurrencyOption => Boolean(c));
}

/**
 * La devise après un changement de pays : gardée si le nouveau pays l'emploie,
 * effacée sinon. Jamais une devise choisie à la place du marchand.
 */
export function deviseApresChangementDePays(devise: string, pays: string): string {
  return devisesDuPays(pays).some((c) => c.code === devise) ? devise : AUCUNE_DEVISE;
}

/** Le refus d'une devise absente, mot pour mot celui du serveur. */
export const DEVISE_A_CHOISIR = "Choisissez la devise de l'établissement.";
