/**
 * Inscription, étape 2 : « Votre établissement ».
 *
 * Miroir de la seconde étape de `app/auth/register/page.tsx` : le nom, le
 * type, le pays PUIS la devise, les conditions.
 *
 * **Un seul téléphone, celui du propriétaire, saisi à l'étape 1 et obligatoire.**
 * Le formulaire en demandait deux pour le même commerçant ; le serveur range
 * celui qui reste sur son compte et en fait le téléphone de départ de la
 * boutique (tickets, relances), modifiable ensuite dans les paramètres.
 *
 * **Le pays décide des devises proposées, et aucune n'est présélectionnée** :
 * la devise ne se change plus après la création, le marchand la choisit lui-même
 * (`features/inscription/pays-et-devises.ts`, qui lit la table du noyau : la
 * RDC en offre deux, le franc congolais et le dollar). La ville n'est plus
 * demandée : le propriétaire la renseigne dans ses paramètres.
 *
 * ⚠ Le type, le pays et la devise sont des `ChampSelect` : sa doctrine réserve
 * `DeclencheurSelect` + `ListeChoix` aux formulaires DÉJÀ en feuille, or cet
 * écran est un `Screen` plein, et son apparence `champ` aligne la hauteur et la
 * bordure sur les deux `Input` au-dessus.
 *
 * **Verrou anti-double-envoi en `useRef`, posé AVANT tout `setState`.** Un
 * `useState` ne se lit pas dans le même tour de boucle ; deux appuis rapprochés
 * créeraient deux boutiques, ce qui est irréparable.
 */
import { useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";

import { SUPPORTED_COUNTRIES } from "@vente-facile/core";

import { ApiError, readableMessage } from "@/api/errors";
import {
  DEVISE_A_CHOISIR,
  deviseApresChangementDePays,
  devisesDuPays,
} from "@/features/inscription/pays-et-devises";
import { ChampCodeParrainage } from "@/parrainage/champ-code";
import { affichage } from "@/parrainage/code";
import { useSession } from "@/session/provider";
import { EchecInscription, type TypeEtablissement } from "@/session/session";
import {
  Banner,
  Button,
  ChampSelect,
  FormField,
  Icon,
  Input,
  type OptionSelect,
  Pressable,
  Screen,
  Stepper,
  Text,
  useCibles,
} from "@/ui";
import { useInscription } from "./_layout";

/** Le refus du code par le serveur (`referral_code`), s'il y en a un. */
function refusDuCodeDe(cause: unknown): string | null {
  if (!(cause instanceof ApiError) || cause.status !== 400) return null;
  const corps = cause.body as { referral_code?: unknown } | undefined;
  const champ = corps?.referral_code;
  if (Array.isArray(champ) && champ.length) return String(champ[0]);
  if (typeof champ === "string" && champ) return champ;
  return null;
}

/** Les six types, avec les libellés exacts de l'assistant web : une liste simple. */
const TYPES: OptionSelect[] = [
  { valeur: "boutique", label: "Boutique" },
  { valeur: "supermarket", label: "Supermarché" },
  { valeur: "pharmacy", label: "Pharmacie" },
  { valeur: "depot", label: "Dépôt" },
  { valeur: "restaurant", label: "Restaurant" },
  { valeur: "other", label: "Autre" },
];

/** Les pays du noyau, la même liste que le sélecteur web. */
const PAYS: OptionSelect[] = SUPPORTED_COUNTRIES.map((p) => ({
  valeur: p.value,
  label: p.label,
}));

/**
 * Les devises du pays retenu.
 *
 * ⚠ LE CODE EST EN TÊTE DU LIBELLÉ : c'est par le code qu'un marchand cherche
 * sa monnaie, et c'est ce que le déclencheur replié doit annoncer.
 */
function devisesProposees(pays: string): OptionSelect[] {
  return devisesDuPays(pays).map((d) => ({ valeur: d.code, label: `${d.code} - ${d.name}` }));
}

export default function Etablissement() {
  const { min: cible } = useCibles();
  const { saisie, poser } = useInscription();
  const { chooseOrganization, inscrire } = useSession();
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGenerale, setErreurGenerale] = useState<string | null>(null);
  /** Renseigné quand la boutique EXISTE mais que le terminal n'est pas enrôlé. */
  const [aEnroler, setAEnroler] = useState<string | null>(null);
  const [cgu, setCgu] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const verrou = useRef(false);

  async function creer() {
    if (verrou.current) return;

    const e: Record<string, string> = {};
    if (saisie.organization_name.trim().length < 2)
      e.organization_name = "Le nom de l'établissement est obligatoire";
    // Le serveur exige ce champ NON VIDE : le message le dit plutôt que de
    // laisser l'utilisateur découvrir un 400 après coup.
    if (!saisie.currency) e.currency = DEVISE_A_CHOISIR;
    if (!cgu) e.cgu = "Vous devez accepter les conditions";
    setErreurs(e);
    if (Object.keys(e).length > 0) return;

    verrou.current = true;
    setEnvoi(true);
    setErreurGenerale(null);
    try {
      await inscrire(
        {
          first_name: saisie.first_name.trim(),
          last_name: saisie.last_name.trim(),
          email: saisie.email.trim(),
          phone: saisie.phone.trim(),
          password: saisie.password,
          password_confirm: saisie.password_confirm,
        },
        {
          organization_name: saisie.organization_name.trim(),
          business_type: saisie.business_type,
          currency: saisie.currency,
          country: saisie.country,
          ...(saisie.referral_code.trim() ? { referral_code: affichage(saisie.referral_code) } : {}),
        }
      );
      // La garde de session reprend la main : elle mène au code PIN.
    } catch (error) {
      if (error instanceof EchecInscription && error.etape === "enrolement") {
        // On ne perd RIEN : les jetons sont écrits et la boutique existe. On ne
        // repropose surtout pas de la créer, ce qui en ferait une seconde.
        setAEnroler(error.organizationId ?? null);
      } else {
        const cause = error instanceof EchecInscription ? error.cause : error;
        const refusDuCode = refusDuCodeDe(cause);
        if (refusDuCode) {
          // Le code refusé annule TOUTE l'inscription côté serveur (ni compte,
          // ni boutique) : on le dit sous son champ, et le marchand corrige.
          setErreurs({ referral_code: refusDuCode });
          return;
        }
        setErreurGenerale(
          readableMessage(
            (cause as { body?: unknown })?.body,
            "La création n'a pas abouti. Vérifiez vos informations et réessayez."
          )
        );
      }
    } finally {
      verrou.current = false;
      setEnvoi(false);
    }
  }

  /**
   * Reprendre un enrôlement interrompu.
   *
   * ⚠ **ON PASSE PAR LE FOURNISSEUR, JAMAIS PAR `enrollDevice` EN DIRECT.**
   *
   * `chooseOrganization` fait exactement le même appel, plus deux choses qui
   * manquaient ici. D'abord le VERDICT sur la base locale : un instantané écrit
   * sans lui se ferait adopter par les données du compte précédent au prochain
   * démarrage, et les deux établissements fusionneraient - c'est le défaut que
   * `session/proprietaire.ts` existe pour fermer. Ensuite `setStatus` : sans
   * lui l'état restait `anonymous`, la garde renvoyait aussitôt à la connexion,
   * et le marchand ne pouvait PAS reprendre son enrôlement. Le
   * `router.replace("/")` qui se trouvait ici combattait la garde au lieu de la
   * laisser faire ; elle navigue seule dès que le statut bascule.
   */
  async function reprendreEnrolement() {
    if (!aEnroler || verrou.current) return;
    verrou.current = true;
    setEnvoi(true);
    try {
      await chooseOrganization(aEnroler);
    } catch {
      setErreurGenerale("L'enregistrement du terminal n'a pas abouti. Réessayez.");
    } finally {
      verrou.current = false;
      setEnvoi(false);
    }
  }

  if (aEnroler) {
    return (
      <Screen scroll centre gabarit="etroit">
        <View className="gap-4">
          <Banner
            tone="success"
            title="Votre boutique est créée"
            message="Il reste à enregistrer ce terminal pour pouvoir vendre hors ligne."
          />
          {erreurGenerale ? (
            <Banner tone="destructive" title="Échec" message={erreurGenerale} />
          ) : null}
          <Button fullWidth size="lg" loading={envoi} onPress={() => void reprendreEnrolement()}>
            Enregistrer ce terminal
          </Button>
        </View>
      </Screen>
    );
  }

  return (
    <Screen scroll centre gabarit="etroit">
      <View className="mb-6">
        <Stepper etapes={["Vos informations", "Votre établissement"]} courante={1} />
      </View>

      <View className="gap-4">
        <FormField label="Nom de l'établissement" required error={erreurs.organization_name}>
          <Input
            value={saisie.organization_name}
            onChangeText={(v) => poser({ organization_name: v })}
            placeholder="Ma Boutique"
            invalid={Boolean(erreurs.organization_name)}
          />
        </FormField>

        <FormField label="Type d'établissement" required>
          <ChampSelect
            valeur={saisie.business_type}
            onChange={(v) => {
              // Obligatoire et toujours renseigné : pas d'entrée « aucun choix ».
              if (v) poser({ business_type: v as TypeEtablissement });
            }}
            options={TYPES}
            titre="Type d'établissement"
            accessibilityLabel="Type d'établissement"
          />
        </FormField>

        <FormField
          label="Pays"
          required
          hint="Il décide des devises proposées, s'imprime en tête de vos tickets et se modifie ensuite dans les paramètres."
        >
          <ChampSelect
            valeur={saisie.country}
            onChange={(v) => {
              if (!v) return;
              // La devise que le nouveau pays n'emploie pas s'efface : jamais
              // une devise choisie à la place du marchand.
              poser({ country: v, currency: deviseApresChangementDePays(saisie.currency, v) });
            }}
            options={PAYS}
            titre="Pays"
            accessibilityLabel="Pays"
          />
        </FormField>

        {/* L'avertissement est SOUS le champ, comme sur le web : c'est une
            décision irréversible, elle ne se cache pas dans une info-bulle. */}
        <FormField
          label="Devise"
          required
          error={erreurs.currency}
          hint="Elle sera utilisée dans tout votre établissement et ne pourra plus être modifiée après la création."
        >
          <ChampSelect
            valeur={saisie.currency || null}
            onChange={(v) => {
              if (!v) return;
              poser({ currency: v });
              if (erreurs.currency) setErreurs(({ currency: _retire, ...reste }) => reste);
            }}
            options={devisesProposees(saisie.country)}
            titre="Devise"
            indication="Choisissez la devise"
            invalid={Boolean(erreurs.currency)}
            accessibilityLabel="Devise"
          />
        </FormField>

        <ChampCodeParrainage
          valeur={saisie.referral_code}
          onChange={(v) => {
            poser({ referral_code: v });
            if (erreurs.referral_code) setErreurs(({ referral_code: _retire, ...reste }) => reste);
          }}
          erreur={erreurs.referral_code}
        />

        <Pressable
          onPress={() => setCgu((v) => !v)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: cgu }}
          accessibilityLabel="J'accepte les conditions d'utilisation"
          style={{ minHeight: cible }}
          className="flex-row items-center gap-3 py-2"
        >
          <View
            className={`h-6 w-6 items-center justify-center rounded border-2 ${
              cgu ? "border-primary bg-primary" : "border-border"
            }`}
          >
            {/* Une icône et non un « ✓ » : un glyphe dans une case de 21 points
                n'a pas à grandir avec l'échelle de texte. */}
            {cgu ? <Icon name="Check" size={14} color="primaryForeground" /> : null}
          </View>
          <Text variant="bodySmall" className="flex-1">
            J'accepte les conditions d'utilisation et la politique de confidentialité
          </Text>
        </Pressable>
        {erreurs.cgu ? <Text variant="error">{erreurs.cgu}</Text> : null}

        {erreurGenerale ? (
          <Banner tone="destructive" title="La création n'a pas abouti" message={erreurGenerale} />
        ) : null}
      </View>

      <View className="mt-6 flex-row gap-3">
        <View className="flex-1">
          <Button variant="outline" fullWidth leftIcon="ArrowLeft" onPress={() => router.back()}>
            Retour
          </Button>
        </View>
        <View className="flex-1">
          <Button fullWidth leftIcon="Check" loading={envoi} onPress={() => void creer()}>
            Créer ma boutique
          </Button>
        </View>
      </View>
    </Screen>
  );
}
