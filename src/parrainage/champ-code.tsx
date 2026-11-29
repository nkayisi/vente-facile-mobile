/**
 * Le champ du code de parrainage, sur l'inscription d'un marchand.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ FACULTATIF, ET ABSENT TANT QUE LE PARRAINAGE N'EST PAS OUVERT.           │
 * │                                                                          │
 * │ Module éteint, parrainages fermés, serveur ancien ou réseau en panne :   │
 * │ le composant ne rend RIEN, et l'inscription est celle d'avant. Il ne     │
 * │ bloque jamais l'envoi : un code refusé l'est par le SERVEUR, qui le dit  │
 * │ (`referral_code`) sans rien créer, et l'écran le montre sous ce champ.   │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * « Code de : Awa K. » : le vendeur reconnaît la personne qui lui a donné le
 * code, sans qu'on lui en dise plus.
 */
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { FormField, Input } from "@/ui";

import { etatDuParrainage, verifierCode, type VerificationCode } from "./api";
import { normaliser } from "./code";

/**
 * ⚠ LE CODE SE MET EN MAJUSCULES À CHAQUE FRAPPE, ET ANDROID L'ÉCRIT DEUX FOIS
 * SI L'ON N'Y PREND GARDE. Réécrire le texte dans `onChangeText` pendant que le
 * clavier prédictif compose un mot fait doubler des caractères (défaut connu de
 * React Native). `visible-password` coupe les suggestions sur Android sans rien
 * masquer ; iOS garde son clavier ordinaire, déjà en majuscules.
 */
export function proprietesDeSaisie() {
  return {
    autoCapitalize: "characters",
    autoCorrect: false,
    autoComplete: "off",
    spellCheck: false,
    importantForAutofill: "no",
    // Pas de `maxLength` : il couperait un code COLLÉ avec ses séparateurs avant
    // leur nettoyage ; `normaliser` borne après.
    keyboardType: Platform.OS === "android" ? "visible-password" : "default",
  } as const;
}

const ATTENTE_MS = 450;

function indiceDuChamp(enCours: boolean, verification: VerificationCode | null): string {
  if (enCours) return "Vérification du code…";
  if (verification?.valide) return `Code de : ${verification.titulaire}`;
  return "Facultatif : le code de la personne qui vous a fait connaître Vente Facile.";
}

export function ChampCodeParrainage({
  valeur,
  onChange,
  erreur,
}: {
  valeur: string;
  onChange: (v: string) => void;
  /** Le refus du serveur, à l'envoi. */
  erreur?: string;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [verification, setVerification] = useState<VerificationCode | null>(null);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    let annule = false;
    void etatDuParrainage().then((etat) => {
      if (!annule) setOuvert(etat.saisie_ouverte);
    });
    return () => {
      annule = true;
    };
  }, []);

  useEffect(() => {
    if (!ouvert) return;
    const saisie = valeur.trim();
    let annule = false;
    const minuteur = setTimeout(
      () => {
        if (!saisie) {
          setVerification(null);
          setEnCours(false);
          return;
        }
        setEnCours(true);
        void verifierCode(saisie).then((r) => {
          if (annule) return;
          setVerification(r);
          setEnCours(false);
        });
      },
      saisie ? ATTENTE_MS : 0
    );
    return () => {
      annule = true;
      clearTimeout(minuteur);
    };
  }, [valeur, ouvert]);

  if (!ouvert) return null;

  const refus = erreur || (verification && !verification.valide ? verification.message : undefined);
  const indice = indiceDuChamp(enCours, verification);

  return (
    <FormField label="Code de parrainage" hint={refus ? undefined : indice} error={refus || undefined}>
      <Input
        value={valeur}
        onChangeText={(v) => onChange(normaliser(v))}
        placeholder="Ex. : AWA2026"
        {...proprietesDeSaisie()}
        invalid={Boolean(refus)}
        accessibilityLabel="Code de parrainage"
      />
    </FormField>
  );
}
