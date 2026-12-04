/**
 * La feuille « Bilan de caisse » : l'Actif, le Passif et la Synthèse de la
 * fenêtre de l'onglet (mois, année ou période), et leurs documents. Miroir de
 * `frontend/components/cashbook/rapports/bilan-de-caisse-dialog.tsx`.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE FICHIER SUIT CE QUE LA FEUILLE MONTRE.                               │
 * │                                                                          │
 * │ Les trois boutons du pied téléchargent la vue affichée, DANS le tri      │
 * │ choisi : le serveur range les lignes et écrit le tri en tête du          │
 * │ document. Depuis « Exporter » de l'écran, sans cette feuille, le bilan   │
 * │ sort dans l'ordre alphabétique.                                          │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ UNE SEULE `Sheet`. Les vues et les tris s'échangent DANS la feuille : en
 * empiler une seconde donnerait un voile sur un voile et deux `onRequestClose`
 * qui se disputent le bouton retour d'Android.
 *
 * ⚠ LE BILAN EXIGE LE RÉSEAU, comme les rapports de caisse : le report à
 * nouveau se relève sur tout l'historique, que le terminal ne détient pas. La
 * feuille le DIT plutôt que d'afficher un tableau vide, qui se lirait « rien à
 * signaler ».
 *
 * Montée À L'OUVERTURE par l'écran : chaque ouverture repart de l'Actif et du
 * tri alphabétique, sans effet de remise à zéro à tenir en phase.
 */
import { formatTimeFr } from "@vente-facile/core";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";

import { ApiError } from "@/api/errors";
import { useMonnaie } from "@/data/devises";
import { useEnLigne } from "@/data/reseau";
import {
  chargerBilanCaisse,
  parametresFenetre,
  type FenetreCaisse,
} from "@/data/rapports-caisse";
import {
  accentDeLigne,
  AIDE_DE_VUE,
  texteDuMontant,
  texteDuNombre,
  titreDeVue,
  tonDuMontant,
  TRI_PAR_DEFAUT,
  TRIS_BILAN,
  VUES_BILAN,
  type BilanCaisse,
  type RangDuBilan,
  type TriDuBilan,
  type VueBilan,
} from "@/features/caisse/rapport-caisse";
import {
  etatDuBilan,
  relireAuRetour,
  type BilanLu,
  type ReponseBilan,
} from "@/features/caisse/etat-bilan";
import { telechargerDocument, type FormatExport } from "@/features/export/telecharger";
import {
  Banner, Button, Chip, ChipRow, Segmented, Sheet, Spinner,
  Tableau, Text, useToast, type ColonneTableau, type IconName,
} from "@/ui";

const URL_EXPORT = "/cash-movements/export-report/";

const FORMATS: { format: FormatExport; label: string; icone: IconName }[] = [
  { format: "pdf", label: "PDF", icone: "FileText" },
  { format: "xlsx", label: "Excel", icone: "FileSpreadsheet" },
  { format: "csv", label: "CSV", icone: "Table" },
];

/** La classe d'un ton de montant : celle des jetons, jamais une couleur en dur. */
const CLASSE_DU_TON = { success: "text-success", destructive: "text-destructive" } as const;

export function FeuilleBilan({
  fenetre,
  libelle,
  onFermer,
}: {
  /** La fenêtre de l'onglet, telle que le rapport la lit. */
  fenetre: FenetreCaisse;
  /** Le nom de la fenêtre, le temps que le serveur rende le sien. */
  libelle: string;
  onFermer: () => void;
}) {
  const money = useMonnaie();
  const toast = useToast();
  const enLigne = useEnLigne();

  const [vue, setVue] = useState<VueBilan>("actif");
  const [tri, setTri] = useState<TriDuBilan>(TRI_PAR_DEFAUT);
  const [envoi, setEnvoi] = useState<FormatExport | null>(null);
  /** « Réessayer » : une demande de plus, donc une clé de plus. */
  const [essai, setEssai] = useState(0);

  /**
   * La réponse est rangée SOUS LA CLÉ DE SA DEMANDE, et le chargement s'en
   * déduit : la réponse en main n'est pas celle de la demande en cours.
   *
   * ⚠ Changer deux fois de tri en une seconde lance deux requêtes ; le
   * nettoyage de l'effet écarte la première, sans quoi, revenue en dernier,
   * elle remplacerait le tableau du tri affiché par celui du tri d'avant.
   *
   * `cleBilan` (fenêtre et tri, sans l'essai) dit si deux demandes portent sur
   * LE MÊME bilan : c'est elle qui décide si un échec garde le tableau lu.
   */
  const cleBilan = useMemo(() => JSON.stringify([fenetre, tri]), [fenetre, tri]);
  const cle = `${cleBilan}#${essai}`;
  const [reponse, setReponse] = useState<ReponseBilan | null>(null);
  const [lu, setLu] = useState<BilanLu | null>(null);

  /**
   * ⚠ LE RÉSEAU N'EST PAS UNE DÉPENDANCE DE LA DEMANDE. Il l'était : une
   * coupure relançait la demande, qui échouait et effaçait le tableau. Seul
   * le RETOUR du réseau relance, et seulement après un échec ; il se lit ici,
   * pendant le rendu, comme React l'admet pour une valeur qui en suit une
   * autre (pas un effet, qui coûterait un rendu de plus).
   */
  const [etaitEnLigne, setEtaitEnLigne] = useState(enLigne);
  if (enLigne !== etaitEnLigne) {
    setEtaitEnLigne(enLigne);
    if (relireAuRetour({ enLigne, etaitEnLigne, cle, reponse })) setEssai((n) => n + 1);
  }

  useEffect(() => {
    let annule = false;
    chargerBilanCaisse(fenetre, tri).then(
      (bilanRecu) => {
        if (annule) return;
        setReponse({ cle, cleBilan, bilan: bilanRecu, erreur: null });
        setLu({ cleBilan, bilan: bilanRecu, luA: Date.now() });
      },
      (e: unknown) => {
        if (annule) return;
        const horsLigne = e instanceof ApiError && e.kind === "network";
        setReponse({
          cle,
          cleBilan,
          bilan: null,
          erreur: {
            horsLigne,
            message: e instanceof Error ? e.message : "Le bilan n'a pas pu être chargé.",
          },
        });
      }
    );
    return () => {
      annule = true;
    };
  }, [cle, cleBilan, fenetre, tri]);

  const { bilan, chargement, erreur, luA } = useMemo(
    () => etatDuBilan({ cle, cleBilan, reponse, lu }),
    [cle, cleBilan, reponse, lu]
  );

  const telecharger = async (format: FormatExport) => {
    setEnvoi(format);
    try {
      await telechargerDocument(
        URL_EXPORT,
        { scope: fenetre.portee, ...parametresFenetre(fenetre), vue, tri },
        format,
        // La PÉRIODE nomme le fichier : deux tirages de deux mois
        // s'écraseraient sinon sous un seul nom.
        `${titreDeVue(vue)} ${bilan?.label ?? libelle}`
      );
    } catch (e) {
      toast.erreur(e instanceof Error ? e.message : "Le document n'a pas pu être produit.");
    } finally {
      setEnvoi(null);
    }
  };

  const colonnes = useMemo(
    () => colonnesDuBilan(vue, bilan, (m, d) => money.amountOnly(m, d)),
    [vue, bilan, money]
  );

  /** Le tableau, la roue du premier chargement, ou l'échec sans rien à garder. */
  const contenu = () => {
    if (bilan) {
      return (
        <View className={chargement ? "gap-3 opacity-60" : "gap-3"}>
          <Tableau
            colonnes={colonnes}
            lignes={bilan.vues[vue]}
            cle={(l) => l.key}
            accent={(l) => accentDeLigne(l.style)}
            messageVide="Aucun mouvement sur cette période."
          />
          {bilan.show_converted ? (
            <Text variant="caption">
              {`Total converti en ${bilan.converted_currency} : les entrées et les sorties au taux de chaque mouvement, les soldes au taux du jour.${
                vue === "synthese" ? " L'écart entre les deux se lit sur sa ligne." : ""
              }`}
            </Text>
          ) : null}
        </View>
      );
    }
    if (chargement) {
      return (
        <View className="items-center py-10">
          <Spinner />
        </View>
      );
    }
    if (!erreur) return null;
    return (
      <Banner
        tone={erreur.horsLigne ? "warning" : "destructive"}
        title={erreur.horsLigne ? "Bilan indisponible hors ligne" : "Bilan indisponible"}
        message={
          erreur.horsLigne
            ? "Le report à nouveau se relève sur tout l'historique de la caisse, que ce terminal ne détient pas."
            : erreur.message
        }
        action={{ label: "Réessayer", onPress: () => setEssai((n) => n + 1) }}
      />
    );
  };

  return (
    <Sheet
      ouvert
      onFermer={onFermer}
      titre="Bilan de caisse"
      taille="large"
      pied={
        <View className="gap-2">
          <Text variant="caption">Le document reprend la vue et le tri affichés.</Text>
          <View className="flex-row gap-2">
            {FORMATS.map(({ format, label, icone }) => (
              <View key={format} className="flex-1">
                <Button
                  variant={format === "pdf" ? "primary" : "outline"}
                  leftIcon={icone}
                  loading={envoi === format}
                  disabled={!bilan || chargement || envoi !== null || !enLigne}
                  onPress={() => void telecharger(format)}
                  fullWidth
                >
                  {label}
                </Button>
              </View>
            ))}
          </View>
        </View>
      }
    >
      <View className="gap-3 pb-2">
        <View>
          <Text variant="label">{bilan?.label ?? libelle}</Text>
          <Text variant="caption" className="mt-0.5">
            {AIDE_DE_VUE[vue]}
          </Text>
        </View>

        <Segmented
          options={VUES_BILAN.map((v) => ({ valeur: v.valeur, label: v.label }))}
          valeur={vue}
          onChange={(v) => setVue(v as VueBilan)}
        />

        <View>
          <Text variant="label" className="mb-1.5">
            Trier par
          </Text>
          <ChipRow>
            {TRIS_BILAN.map((t) => (
              <Chip
                key={t.valeur}
                label={t.label}
                actif={tri === t.valeur}
                onPress={() => setTri(t.valeur)}
              />
            ))}
          </ChipRow>
        </View>

        {bilan && erreur && luA !== null ? (
          <Banner
            tone="warning"
            title={
              erreur.horsLigne
                ? `Hors ligne : bilan lu à ${formatTimeFr(new Date(luA))}`
                : `Bilan lu à ${formatTimeFr(new Date(luA))}`
            }
            message={
              erreur.horsLigne
                ? "Le tableau ci-dessous est celui de votre dernière lecture. Il se relira au retour du réseau."
                : `La relecture n'a pas abouti : ${erreur.message}`
            }
            action={{ label: "Réessayer", onPress: () => setEssai((n) => n + 1) }}
          />
        ) : null}

        {contenu()}
      </View>
    </Sheet>
  );
}

/**
 * Motif | Nombre | une colonne par devise | Total converti.
 *
 * ⚠ AUCUNE SOMME ENTRE DEVISES : chaque monnaie a sa colonne, et la colonne
 * convertie se pose À CÔTÉ, jamais à leur place. Elle n'existe que dès deux
 * devises (`show_converted`), sans quoi elle répéterait celle de la devise.
 */
function colonnesDuBilan(
  vue: VueBilan,
  bilan: BilanCaisse | null,
  formater: (montant: string, devise: string) => string
): ColonneTableau<RangDuBilan>[] {
  const ton = (style: RangDuBilan["style"], valeur: string | null | undefined) => {
    const t = tonDuMontant(vue, style, valeur);
    return t ? CLASSE_DU_TON[t] : null;
  };
  const devises = bilan?.currencies ?? [];
  return [
    // 180 points : « Remboursements fournisseurs » tient sur deux lignes.
    { cle: "motif", entete: "Motif", largeur: 180, valeur: (l) => l.label },
    { cle: "nombre", entete: "Nombre", largeur: 76, mesure: true, valeur: (l) => texteDuNombre(l.count) },
    ...devises.map<ColonneTableau<RangDuBilan>>((devise) => ({
      cle: `devise:${devise}`,
      entete: devise,
      // 120 points : un montant en francs à sept chiffres, sans repli.
      largeur: 120,
      mesure: true,
      valeur: (l) => texteDuMontant(l.amounts?.[devise], devise, formater),
      ton: (l) => ton(l.style, l.amounts?.[devise]),
    })),
    ...(bilan?.show_converted
      ? [
          {
            cle: "converti",
            entete: `Total converti (${bilan.converted_currency})`,
            largeur: 150,
            mesure: true,
            valeur: (l: RangDuBilan) =>
              texteDuMontant(l.converted, bilan.converted_currency, formater),
          },
        ]
      : []),
  ];
}
