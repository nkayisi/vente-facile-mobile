/**
 * Créer un article, dans la structure et les mots du back-office.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ QUATRE CHAMPS ÉTAIENT DES RANGÉES DE PUCES, ET ELLES DISPARAISSAIENT.   │
 * │                                                                          │
 * │ Catégorie, marque, unité et contenant vivaient dans un `ChipRow` : sur   │
 * │ un établissement à trente catégories, la rangée défilait horizontalement │
 * │ sans que rien n'indique où elle s'arrête, et il fallait la parcourir au  │
 * │ doigt pour trouver une entrée. Pire, le champ ENTIER disparaissait quand │
 * │ la liste était vide : sur un établissement neuf, le marchand ne pouvait  │
 * │ ni voir que le champ existait, ni savoir où le remplir.                  │
 * │                                                                          │
 * │ Ce sont désormais des `ChampSelect` : un déclencheur qui NOMME le choix  │
 * │ courant, une feuille qui liste, et un message quand il n'y a rien à      │
 * │ lister. Le champ ne disparaît plus jamais.                               │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * **Trois modes de vente, comme le back-office**, et non plus le seul détail
 * avec un conditionnement facultatif. Chaque canal porte son couple achat /
 * vente : le détail à l'unité, le gros pour un CONTENANT entier. Le canal
 * détail est toujours exprimé à l'unité de détail, qui est aussi l'unité de
 * base du stock : c'est la seule grandeur avec laquelle le coût moyen pondéré
 * et les lots FIFO savent travailler.
 *
 * **Le SKU est saisi, et il est unique par établissement.** Deux terminaux
 * hors ligne peuvent en fabriquer le même ; le second sera refusé - refus
 * DÉTERMINISTE, donc quarantaine, avec le message qui va bien. C'est le prix
 * d'une création hors ligne, et il est assumé : mieux vaut un refus lisible
 * qu'un code inventé par la machine que personne ne reconnaît en rayon.
 */
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  AUCUN_ENTREPOT_CHOISI,
  basculerEntrepot,
  basculerTout,
  cochesInitiales,
  computeMargin,
  formatFixedFr,
  libelleToutSelectionner,
  pluralizeUnit,
  toutCoche,
} from "@vente-facile/core";

import { articleAEditer, referentiel } from "@/data/articles";
import { useMonnaie } from "@/data/devises";
import { useLecture } from "@/data/live";
import {
  lireChamp,
  refusDeSaisie,
  saisiePrete,
  skuDepuis,
} from "@/features/inventaire/saisie-article";
import {
  creationsReferentielEnAttente,
  creerArticle,
  modificationsReferentielEnAttente,
  modifierArticle,
  type ModeVente,
} from "@/features/inventaire/actes";
import { valeursDepuisCorps, type ValeursArticle } from "@/features/inventaire/edition-article";
import { BandeauEnvoi } from "@/features/sync/bandeau-envoi";
import type { EtatEnvoi } from "@/sync";
import { ChampPhoto, type PhotoChoisie } from "@/features/inventaire/champ-photo";
import { rangerPhoto } from "@/features/inventaire/photos";
import {
  MESSAGE_VIDE,
  optionsReferentiel,
} from "@/features/inventaire/options-referentiel";
import { TuilesModeVente } from "@/features/inventaire/tuile-mode-vente";
import { useEntrepotsDuMembre } from "@/features/perimetre/use-entrepots";
import {
  Flux,
  AppBar, Banner, Button, Card, CardHeader, ChampSelect, EmptyState, FormField, Input,
  ListeChoixMultiple,
  RangeeChamps,
  Screen, Spinner, Switch, Text, useToast,
} from "@/ui";

/**
 * Créer OU modifier un article (lot L12) : le même formulaire, pour que les
 * deux gestes ne puissent pas appliquer deux règles. `?id=` ouvre une fiche
 * existante ; le formulaire n'est monté qu'une fois ses valeurs lues, donc
 * il les reçoit à l'initialisation, sans effet qui les reposerait par-dessus
 * une saisie.
 */
export default function EcranArticle() {
  const { id, nom, codeBarres, retour, entrepot } = useLocalSearchParams<{
    id?: string;
    nom?: string;
    codeBarres?: string;
    retour?: string;
    /** L'entrepôt du contexte (la caisse, la feuille), coché d'office. */
    entrepot?: string;
  }>();
  if (!id) {
    // ┌────────────────────────────────────────────────────────────────────┐
    // │ UNE RECHERCHE SANS RÉSULTAT OUVRE CET ÉCRAN PRÉ-REMPLI.            │
    // │                                                                    │
    // │ `nom` ou `codeBarres` : ce que le vendeur a déjà cherché ou scanné, │
    // │ pour qu'il ne retape rien. `retour` : l'écran a été ouvert depuis  │
    // │ un autre (le comptoir, une feuille), à qui il rend la main une fois │
    // │ l'article créé. Pas d'ajout au panier : le vendeur revient le      │
    // │ chercher, et le comptoir relit prix et stock comme pour tout autre. │
    // └────────────────────────────────────────────────────────────────────┘
    return (
      <FormulaireArticle
        prerempli={{ nom: nom ?? "", codeBarres: codeBarres ?? "" }}
        rendreLaMain={retour === "1"}
        entrepotDuContexte={entrepot ?? null}
      />
    );
  }
  return <ModificationArticle id={id} />;
}

function ModificationArticle({ id }: { id: string }) {
  const charger = useCallback(() => articleAEditer(id), [id]);
  // ⚠ PAS de `outbox_operations` dans les tables surveillées : relire à chaque
  //   mouvement du journal remonterait le formulaire pendant la saisie.
  const { donnees, chargement } = useLecture(charger, { tables: ["products"], deps: [id] });
  if (chargement && !donnees) {
    return (
      <Screen>
        <AppBar title="Modifier l'article" />
        <View className="flex-1 items-center justify-center">
          <Spinner />
        </View>
      </Screen>
    );
  }
  if (!donnees) {
    return (
      <Screen padded={false}>
        <AppBar title="Modifier l'article" />
        <EmptyState
          icon="Package"
          title="Article introuvable"
          message="Il n'est ni sur ce terminal, ni dans le journal d'envoi."
          action={{ label: "Retour", onPress: () => router.back() }}
        />
      </Screen>
    );
  }
  return (
    <FormulaireArticle
      key={id}
      fiche={id}
      initial={valeursDepuisCorps(donnees.corps)}
      creationEnFile={donnees.creationEnFile}
      envoiModification={donnees.envoiModification}
    />
  );
}

function FormulaireArticle({
  fiche,
  initial,
  creationEnFile = null,
  envoiModification,
  prerempli,
  rendreLaMain = false,
  entrepotDuContexte = null,
}: {
  fiche?: string;
  initial?: ValeursArticle;
  creationEnFile?: string | null;
  envoiModification?: EtatEnvoi;
  /** Ce qu'une recherche vide a déjà donné (création seulement). */
  prerempli?: { nom: string; codeBarres: string };
  /** Rendre la main à l'écran d'origine au lieu d'ouvrir la fiche. */
  rendreLaMain?: boolean;
  /** Création seulement : l'entrepôt d'où l'on vient, coché d'office. */
  entrepotDuContexte?: string | null;
} = {}) {
  const toast = useToast();
  const money = useMonnaie();
  const enModification = !!fiche;

  const [nom, setNom] = useState(initial?.nom ?? prerempli?.nom ?? "");
  // Un nom pré-rempli propose son SKU : sans lui le bouton resterait fermé
  // sur un champ que le vendeur n'a aucune raison de connaître.
  const [sku, setSku] = useState(
    initial?.sku ?? (prerempli?.nom ? skuDepuis(prerempli.nom) : "")
  );
  const [codeBarres, setCodeBarres] = useState(
    initial?.codeBarres ?? prerempli?.codeBarres ?? ""
  );
  const [categorie, setCategorie] = useState<string | null>(initial?.categorie ?? null);
  const [marque, setMarque] = useState<string | null>(initial?.marque ?? null);
  const [unite, setUnite] = useState<string | null>(initial?.unite ?? null);
  const [photo, setPhoto] = useState<PhotoChoisie | null>(null);

  const [mode, setMode] = useState<ModeVente>(initial?.mode ?? "retail_only");
  const [prixAchat, setPrixAchat] = useState(initial?.prixAchat ?? "");
  const [prixVente, setPrixVente] = useState(initial?.prixVente ?? "");
  const [parContenant, setParContenant] = useState(initial?.parContenant ?? "");
  const [uniteContenant, setUniteContenant] = useState<string | null>(initial?.uniteContenant ?? null);
  const [prixAchatGros, setPrixAchatGros] = useState(initial?.prixAchatGros ?? "");
  const [prixVenteGros, setPrixVenteGros] = useState(initial?.prixVenteGros ?? "");
  const [ouvertureAuto, setOuvertureAuto] = useState(initial?.ouvertureAuto ?? true);

  const [taxable, setTaxable] = useState(initial?.taxable ?? false);
  const [tauxTva, setTauxTva] = useState(initial?.tauxTva ?? "");
  const [suitLeStock, setSuitLeStock] = useState(initial?.suitLeStock ?? true);
  const [perissable, setPerissable] = useState(initial?.perissable ?? false);
  const [seuil, setSeuil] = useState(initial?.seuil ?? "");
  const [envoi, setEnvoi] = useState(false);

  // ┌────────────────────────────────────────────────────────────────────────┐
  // │ OÙ L'ARTICLE NAÎT DISPONIBLE (création seulement).                    │
  // │                                                                        │
  // │ Rien n'est coché d'office, sauf l'entrepôt du contexte ou l'unique    │
  // │ entrepôt gérable (`cochesInitiales` du noyau, la règle du web). Au    │
  // │ moins un est exigé. En modification, la disponibilité se gère depuis  │
  // │ la fiche, geste par geste.                                            │
  // │                                                                        │
  // │ `null` tant qu'on n'a rien touché : la liste des entrepôts arrive par │
  // │ une lecture, et un état figé au premier rendu manquerait le contexte. │
  // └────────────────────────────────────────────────────────────────────────┘
  const { actionnables } = useEntrepotsDuMembre();
  const [cochesSaisies, setCoches] = useState<string[] | null>(null);
  const coches = cochesSaisies ?? cochesInitiales(actionnables, entrepotDuContexte);
  const optEntrepots = useMemo(
    () => actionnables.map((e) => ({ valeur: e.id, label: e.nom })),
    [actionnables]
  );
  const sansEntrepot = !enModification && coches.length === 0;

  const { donnees: cats } = useLecture(() => referentiel("categories"), {
    tables: ["categories", "products"],
  });
  const { donnees: marques } = useLecture(() => referentiel("marques"), {
    tables: ["brands", "products"],
  });
  const { donnees: unites } = useLecture(() => referentiel("unites"), {
    tables: ["units", "products"],
  });
  // Le journal, sans quoi une catégorie créée hors ligne il y a deux minutes
  // n'est proposée nulle part - sur le terminal fait pour travailler ainsi.
  const { donnees: creations } = useLecture(creationsReferentielEnAttente, {
    tables: ["outbox_operations"],
  });
  const { donnees: retouches } = useLecture(modificationsReferentielEnAttente, {
    tables: ["outbox_operations"],
  });

  const optCats = useMemo(
    () => optionsReferentiel(cats, creations, retouches, "categories"),
    [cats, creations, retouches]
  );
  const optMarques = useMemo(
    () => optionsReferentiel(marques, creations, retouches, "marques"),
    [marques, creations, retouches]
  );
  const optUnites = useMemo(
    () => optionsReferentiel(unites, creations, retouches, "unites"),
    [unites, creations, retouches]
  );
  // ⚠ Le contenant EXCLUT l'unité de détail : « 1 BOITE contient 12 BOITES »
  // passe le serveur et ne se lit pas en rayon.
  const optContenants = useMemo(
    () => optionsReferentiel(unites, creations, retouches, "unites", { exclure: unite }),
    [unites, creations, retouches, unite]
  );

  const conditionne = mode !== "retail_only";
  const nomDe = (options: { valeur: string; label: string }[], id: string | null) =>
    options.find((o) => o.valeur === id)?.label.trim() ?? null;
  // Les libellés viennent du produit, jamais d'un mot figé, pour que le
  // formulaire parle la langue du marchand (paquet, carton, casier…).
  const motDetail = nomDe(optUnites, unite) ?? "unité";
  const motContenant = nomDe(optContenants, uniteContenant) ?? "contenant";
  const plurielDetail = pluralizeUnit(motDetail, 2);

  const achat = lireChamp(prixAchat);
  const vente = lireChamp(prixVente);
  const achatGros = lireChamp(prixAchatGros);
  const venteGros = lireChamp(prixVenteGros);
  const facteur = lireChamp(parContenant);

  const margeDetail = computeMargin(achat.valeur ?? 0, vente.valeur ?? 0);
  const margeGros = computeMargin(achatGros.valeur ?? 0, venteGros.valeur ?? 0);

  // Les refus vivent dans le module PUR : une règle écrite dans un écran est
  // ce qu'il existe pour empêcher, et celle-ci doit rester le miroir exact de
  // `_validate_packaging`.
  const brute = {
    nom, sku, mode, unite, uniteContenant,
    parContenant, prixVente, prixVenteGros,
  };
  const refus = refusDeSaisie(brute);
  const bloque = envoi || !saisiePrete(brute) || sansEntrepot;

  const valider = async () => {
    if (bloque) return;
    setEnvoi(true);
    try {
      if (fiche) {
        await modifierArticle(
          fiche,
          {
            nom,
            sku,
            codeBarres,
            categorie,
            marque,
            unite,
            mode,
            prixVente: vente.valeur ?? 0,
            prixAchat: achat.valeur ?? 0,
            prixVenteGros: conditionne ? (venteGros.valeur ?? null) : null,
            prixAchatGros: conditionne ? (achatGros.valeur ?? null) : null,
            unitesParContenant: conditionne ? (facteur.valeur ?? null) : null,
            uniteContenant: conditionne ? uniteContenant : null,
            ouvertureAutomatique: ouvertureAuto,
            taxable,
            tauxTva: taxable ? (lireChamp(tauxTva).valeur ?? 0) : null,
            suitLeStock,
            perissable,
            seuilReassort: seuil.trim() ? (lireChamp(seuil).valeur ?? null) : null,
          },
          // ⚠ Un article encore EN FILE ne peut pas être modifié avant d'exister
          //   au serveur : la modification attend sa création, sinon elle part
          //   sur une fiche introuvable et finit en quarantaine.
          { dependDe: creationEnFile ? [creationEnFile] : undefined }
        );
        if (photo) await rangerPhoto(fiche, photo);
        toast.succes("Modification enregistrée. Elle partira à la prochaine synchronisation.");
        router.back();
        return;
      }
      const id = await creerArticle({
        nom,
        sku,
        codeBarres,
        categorie,
        marque,
        unite,
        modeVente: mode,
        prixVente: vente.valeur ?? 0,
        prixAchat: achat.valeur ?? 0,
        ...(conditionne
          ? {
              prixVenteGros: venteGros.valeur ?? undefined,
              prixAchatGros: achatGros.valeur ?? undefined,
              unitesParContenant: facteur.valeur ?? undefined,
              uniteContenant,
              ouvertureAutomatique: ouvertureAuto,
            }
          : {}),
        taxable,
        tauxTva: taxable ? (lireChamp(tauxTva).valeur ?? 0) : undefined,
        suitLeStock,
        perissable,
        seuilReassort: seuil.trim() ? (lireChamp(seuil).valeur ?? undefined) : undefined,
        entrepots: coches,
      });

      // La photo suit sa propre voie : elle exige du multipart, que le journal
      // ne transporte pas. Un échec ici ne perd PAS l'article, qui est en file.
      if (photo) await rangerPhoto(id, photo);

      if (rendreLaMain) {
        // ⚠ PAS la fiche : un article encore en file y serait « introuvable »
        //   tant qu'il n'est pas redescendu. On rend la main à l'écran qui a
        //   ouvert la création ; le vendeur y retrouve l'article dès l'envoi.
        toast.succes("Article créé. Recherchez-le dès son envoi pour l'ajouter.");
        router.back();
        return;
      }
      toast.succes(
        photo
          ? "Article créé. Il partira, photo comprise, à la prochaine synchronisation."
          : "Article créé. Il partira à la prochaine synchronisation."
      );
      router.replace(`/article/${id}`);
    } catch (e) {
      toast.erreur(
        e instanceof Error ? e.message : "L'article n'a pas pu être enregistré."
      );
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Screen scroll padded={false}>
      <AppBar title={enModification ? "Modifier l'article" : "Nouvel article"} />

      <View className="gap-4 p-4">
        {enModification ? (
          <BandeauEnvoi
            envoi={envoiModification}
            titre="Une modification attend déjà son envoi"
            consequence="Le formulaire part de ce que vous aviez saisi. Le comptoir vendra aux nouveaux prix une fois l'envoi fait."
          />
        ) : null}
        {/* --- Identification, dans l'ordre du back-office --------------- */}
        <ChampPhoto photo={photo} onChange={setPhoto} />

        <Flux className="gap-4">
          <Card>
            <CardHeader title="Identification" />
            <FormField label="Nom du produit" required>
              <Input value={nom} onChangeText={setNom} placeholder="Eau 50cl" autoFocus={!enModification} />
            </FormField>
            <RangeeChamps>
              <FormField label="Code SKU" required hint="Unique dans l'établissement.">
                <Input
                  value={sku}
                  onChangeText={setSku}
                  placeholder="EAU-50"
                  autoCapitalize="characters"
                  trailing={
                    !enModification && nom.trim() ? (
                      <Button variant="ghost" size="sm" onPress={() => setSku(skuDepuis(nom))}>
                        Auto
                      </Button>
                    ) : undefined
                  }
                />
              </FormField>
              {/* Clavier ALPHANUMÉRIQUE : un Code 128 ou un QR n'est pas numérique,
                  et un pavé chiffré interdisait de saisir ce qu'on vient de scanner. */}
              <FormField label="Code-barres">
                <Input
                  value={codeBarres}
                  onChangeText={setCodeBarres}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </FormField>
            </RangeeChamps>
            <RangeeChamps>
              <FormField label="Catégorie">
                <ChampSelect
                  valeur={categorie}
                  onChange={setCategorie}
                  options={optCats}
                  titre="Catégorie"
                  libelleVide="Aucune catégorie"
                  messageVide={MESSAGE_VIDE.categories}
                />
              </FormField>
              <FormField label="Marque">
                <ChampSelect
                  valeur={marque}
                  onChange={setMarque}
                  options={optMarques}
                  titre="Marque"
                  libelleVide="Aucune marque"
                  messageVide={MESSAGE_VIDE.marques}
                />
              </FormField>
            </RangeeChamps>
          </Card>

          {/* --- Vente et prix -------------------------------------------- */}
          <TuilesModeVente valeur={mode} onChange={setMode} />

          <Card>
            <FormField
              label={conditionne ? "Unité (détail)" : "Unité"}
              required={conditionne}
              error={refus.unite}
            >
              <ChampSelect
                valeur={unite}
                onChange={setUnite}
                options={optUnites}
                titre="Unité de détail"
                libelleVide="Aucune unité"
                messageVide={MESSAGE_VIDE.unites}
                invalid={!!refus.unite}
              />
            </FormField>

            {conditionne ? (
              <>
                <FormField label="Contenant" required error={refus.contenant}>
                  <ChampSelect
                    valeur={uniteContenant}
                    onChange={setUniteContenant}
                    options={optContenants}
                    titre="Contenant"
                    libelleVide="Aucun contenant"
                    messageVide={MESSAGE_VIDE.unites}
                    invalid={!!refus.contenant}
                  />
                </FormField>
                <FormField
                  label={`1 ${motContenant} contient`}
                  required
                  hint={`En ${plurielDetail}.`}
                  error={refus.facteur}
                >
                  <Input
                    value={parContenant}
                    onChangeText={setParContenant}
                    keyboardType="number-pad"
                    placeholder="12"
                    invalid={!!refus.facteur}
                  />
                </FormField>
              </>
            ) : null}
          </Card>

          {/* Un bloc par canal : le marchand lit d'un trait ce que lui coûte et
              ce que lui rapporte la bouteille, puis le carton. */}
          {mode !== "wholesale_only" ? (
            <Card>
              <CardHeader title={`Vente au détail · ${motDetail}`} />
              {/* « par X », jamais « d'un X » ni « d'une X » : le GENRE d'un nom
                  d'unité n'est pas dérivable sans lexique, et le nom vient du
                  marchand. « par » est invariable et ne s'élide pas. */}
              <RangeeChamps>
                <FormField label={`Prix d'achat par ${motDetail}`}>
                  <Input
                    value={prixAchat}
                    onChangeText={setPrixAchat}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    invalid={achat.refus != null}
                  />
                </FormField>
                <FormField
                  label={`Prix de vente par ${motDetail}`}
                  required
                  hint={
                    margeDetail
                      ? `Marge sur prix de vente : ${formatFixedFr(margeDetail.rate, 1)} %`
                      : undefined
                  }
                  error={
                    refus.prixVente ??
                    (margeDetail?.isNonPositive ? "Vous vendez à perte." : undefined)
                  }
                >
                  <Input
                    value={prixVente}
                    onChangeText={setPrixVente}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    invalid={!!refus.prixVente || !!margeDetail?.isNonPositive}
                  />
                </FormField>
              </RangeeChamps>
            </Card>
          ) : null}

          {conditionne ? (
            <Card>
              <CardHeader title={`Vente en gros · ${motContenant}`} />
              {facteur.valeur && facteur.valeur > 1 ? (
                <Text variant="caption" className="mb-3">
                  1 {motContenant} = {facteur.valeur} {plurielDetail}
                </Text>
              ) : null}
              <RangeeChamps>
                <FormField label={`Prix d'achat par ${motContenant}`}>
                  <Input
                    value={prixAchatGros}
                    onChangeText={setPrixAchatGros}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    invalid={achatGros.refus != null}
                  />
                </FormField>
                <FormField
                  label={`Prix de vente par ${motContenant}`}
                  required
                  hint={
                    margeGros
                      ? `Marge sur prix de vente : ${formatFixedFr(margeGros.rate, 1)} %`
                      : undefined
                  }
                  error={
                    refus.prixVenteGros ??
                    (margeGros?.isNonPositive ? "Vous vendez à perte." : undefined)
                  }
                >
                  <Input
                    value={prixVenteGros}
                    onChangeText={setPrixVenteGros}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    invalid={!!refus.prixVenteGros || !!margeGros?.isNonPositive}
                  />
                </FormField>
              </RangeeChamps>
              {venteGros.valeur && facteur.valeur && facteur.valeur > 1 ? (
                <Text variant="caption">
                  {/* « achetée » s'accorderait avec un nom dont on ignore le genre. */}
                  Soit {money.money(venteGros.valeur / facteur.valeur, money.primaryCode)} par{" "}
                  {motDetail} en achat de gros.
                </Text>
              ) : null}
              {mode === "wholesale_and_retail" ? (
                <View className="mt-3 flex-row items-start justify-between gap-4">
                  <View className="min-w-0 flex-1">
                    <Text variant="bodySmall" className="font-sans-medium">
                      Ouvrir des {pluralizeUnit(motContenant, 2)} automatiquement
                    </Text>
                    <Text variant="caption" className="mt-0.5">
                      Quand il ne reste plus de {plurielDetail} à l&apos;unité, on ouvre
                      un contenant pour servir le client.
                    </Text>
                  </View>
                  <Switch valeur={ouvertureAuto} onChange={setOuvertureAuto} />
                </View>
              ) : null}
            </Card>
          ) : null}

          {/* --- Taxe ------------------------------------------------------ */}
          <Card>
            <CardHeader title="Taxe" />
            <View className="flex-row items-start justify-between gap-4">
              <View className="min-w-0 flex-1">
                <Text variant="bodySmall" className="font-sans-medium">
                  Produit taxable
                </Text>
                <Text variant="caption" className="mt-0.5">
                  Appliquer la TVA à la vente.
                </Text>
              </View>
              <Switch valeur={taxable} onChange={setTaxable} />
            </View>
            {taxable ? (
              <View className="mt-3">
                <FormField label="Taux de TVA (%)">
                  <Input
                    value={tauxTva}
                    onChangeText={setTauxTva}
                    keyboardType="decimal-pad"
                    placeholder="16"
                  />
                </FormField>
              </View>
            ) : null}
          </Card>

          {/* --- Suivi du stock -------------------------------------------- */}
          <Card>
            <CardHeader title="Suivi du stock" />
            <View className="flex-row items-start justify-between gap-4">
              <View className="min-w-0 flex-1">
                <Text variant="bodySmall" className="font-sans-medium">
                  Suivre le stock
                </Text>
                <Text variant="caption" className="mt-0.5">
                  Décompter les quantités à chaque vente. Désactivé, l&apos;article se
                  vend sans jamais être compté : services, consignes, coupe.
                </Text>
              </View>
              <Switch valeur={suitLeStock} onChange={setSuitLeStock} />
            </View>
            {suitLeStock ? (
              <View className="mt-3">
                {/* ⚠ PAVÉ DÉCIMAL, et ce n'en était pas un. `reorder_point` était
                    un `PositiveIntegerField` : le pavé entier était alors juste.
                    La colonne porte désormais trois décimales, parce qu'un
                    commerce qui pèse sa farine veut alerter à 2,5 kg - et un
                    pavé sans virgule rendait ce seuil INSAISISSABLE au doigt. */}
                <FormField
                  label="Seuil d'alerte"
                  hint="Déclenche l'alerte de stock bas. Écrivez par exemple 12 ou 2,5."
                >
                  <Input
                    value={seuil}
                    onChangeText={setSeuil}
                    keyboardType="decimal-pad"
                    placeholder="0"
                  />
                </FormField>
                {/* Périssable : chaque entrée de stock exige alors une date de
                    péremption, et le périmé ne se vend plus. Sans suivi du
                    stock il n'y a pas de lot, donc rien à dater. */}
                <Switch label="Périssable" valeur={perissable} onChange={setPerissable} />
              </View>
            ) : null}
          </Card>

          {/* --- Disponibilité (création) --------------------------------- */}
          {!enModification ? (
            <Card>
              <CardHeader title="Disponible dans" />
              <ListeChoixMultiple
                options={optEntrepots}
                valeurs={coches}
                onBasculer={(id) => setCoches(basculerEntrepot(actionnables, coches, id))}
                messageVide="Aucun entrepôt ne vous est affecté."
                toutSelectionner={{
                  libelle: libelleToutSelectionner(actionnables, coches),
                  coche: toutCoche(actionnables, coches),
                  onBasculer: () => setCoches(basculerTout(actionnables, coches)),
                }}
              />
              {sansEntrepot && optEntrepots.length > 0 ? (
                <Text variant="caption" className="mt-2 text-destructive">
                  {AUCUN_ENTREPOT_CHOISI}
                </Text>
              ) : null}
            </Card>
          ) : null}

          <Banner
            tone="info"
            title="Le SKU doit être unique"
            message="Deux terminaux hors ligne peuvent saisir le même : le second sera refusé et attendra dans « Opérations à corriger »."
          />

          <Button fullWidth size="lg" disabled={bloque} onPress={() => void valider()}>
            {envoi ? "Enregistrement…" : enModification ? "Enregistrer les modifications" : "Créer l'article"}
          </Button>
        </Flux>
      </View>
    </Screen>
  );
}
