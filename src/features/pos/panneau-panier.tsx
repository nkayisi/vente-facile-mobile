/**
 * Le panier en détail : relire, corriger, remiser, encaisser.
 *
 * Deux formes, un seul corps :
 *
 * - `ecran` : l'écran `/pos/panier` d'un téléphone. Il est séparé de la grille
 *   parce qu'un téléphone ne tient pas les deux, et qu'au comptoir ce sont deux
 *   moments distincts : on compose, puis on relit avec le client avant
 *   d'annoncer le montant ;
 * - `panneau` : la colonne de droite du comptoir d'une tablette, toujours
 *   visible à côté de la grille, comme le point de vente du back-office.
 *
 * ⚠ UN SEUL CORPS, ET C'EST LE BUT. Le récapitulatif, la remise, le refus
 * d'encaisser et la mise en attente portent chacun une règle déjà payée (une
 * remise saisie dans la mauvaise devise offrait la vente entière) : deux
 * copies, et la seconde aurait dérivé à la première correction.
 */
import { useEffect, useRef, useState } from "react";
import { FlatList, View } from "react-native";
import { router, usePathname } from "expo-router";

import { formatUnitQuantity, getPackaging } from "@vente-facile/core";

import { devisesAffichables } from "@/features/pos/affichage-devise";
import { useMonnaie } from "@/data/devises";
import { lireNombre } from "@/data/nombres";
import { accord, pluriel } from "@/data/accord";
import { lineGross, looseQuantityOf, type Saisie } from "@vente-facile/core/pos";

import { etiquetteParDefaut, mettreEnAttente } from "@/features/pos/attente";
import { donneesProforma } from "@/features/pos/proforma";
import { PREFIXE, prochainNumero } from "@/features/pos/numerotation";
import { imprimerProforma } from "@/printing/jobs";
import { useSession } from "@/session/provider";
import { sessionOuverte } from "@/features/pos/caisse";
import { FeuilleEncaissement } from "@/features/pos/feuille-encaissement";
import { SelecteurQuantite } from "@/features/pos/selecteur-quantite";
import { plafondRemiseLigne } from "@/features/pos/remise-ligne";
import { usePanier, type LignePanier } from "@/features/pos/panier";
import { allerALaSection } from "@/navigation/aller";
import {
  Button, Dialog, Divider, EmptyState, FormField, Icon, Input, Pressable, Screen, Text, useToast,
  VignetteArticle,
  useCibles,
} from "@/ui";

export function PanneauPanier({
  mode,
  onEncaisser,
}: {
  mode: "ecran" | "panneau";
  /**
   * Qui ouvre l'encaissement. Le comptoir d'une tablette le passe : la feuille
   * vit alors chez lui, et une tablette qu'on tourne en plein paiement ne la
   * referme pas (le panneau, lui, disparaît sous une tablette portrait).
   */
  onEncaisser?: () => void;
}) {
  const { min: cible } = useCibles();
  const panier = usePanier();
  const chemin = usePathname();
  const [enEdition, setEnEdition] = useState<number | null>(null);
  const [remiseOuverte, setRemiseOuverte] = useState(false);
  const [encaissement, setEncaissement] = useState(false);
  const [etiquette, setEtiquette] = useState<string | null>(null);
  // Verrou synchrone AVANT tout `setState` : deux appuis rapprochés rangeraient
  // le panier deux fois, et le second appui viderait un panier déjà vide.
  const verrouAttente = useRef(false);
  const verrouProforma = useRef(false);
  const [proformaEnCours, setProformaEnCours] = useState(false);
  const { snapshot } = useSession();
  const toast = useToast();

  /**
   * Chiffre le panier sur un papier qui dit n'être pas un reçu.
   *
   * Rien n'est enregistré : ni vente, ni devis, ni opération en file. Et le
   * PANIER RESTE EN PLACE - c'est ce qui rend la réimpression possible sans
   * table de documents, et surtout ce qui permet d'encaisser dans la foulée si
   * le client dit oui. Le back-office le vidait, et c'est ce comportement-là
   * qui change.
   */
  const sortirProforma = async () => {
    if (verrouProforma.current || lignes.length === 0) return;
    verrouProforma.current = true;
    setProformaEnCours(true);
    try {
      const caisse = await sessionOuverte();
      const reference = await prochainNumero(
        PREFIXE.proforma,
        snapshot?.device?.device_code ?? ""
      );
      await imprimerProforma(
        donneesProforma({
          reference,
          date: new Date(),
          etat: panier.etat,
          factureBrute: panier.totaux.factureBrute,
          snapshot,
          registerName: caisse?.registerName,
          warehouseName: caisse?.warehouseName ?? undefined,
        })
      );
      toast.succes(`Proforma ${reference}`);
    } catch (e) {
      // L'échec d'impression ne défait rien : il n'y avait rien à défaire.
      toast.erreur(e instanceof Error ? e.message : "L'impression a échoué.");
    } finally {
      verrouProforma.current = false;
      setProformaEnCours(false);
    }
  };

  const lignes = panier.etat.lignes;

  // ┌──────────────────────────────────────────────────────────────────────┐
  // │ LA REMISE SE SAISISSAIT EN DEVISE PRINCIPALE, ET TOUT AUTOUR PARLAIT │
  // │ EN DEVISE DE FACTURE.                                                │
  // │                                                                      │
  // │ `globalDiscountAmount` est en devise PRINCIPALE, comme le noyau le    │
  // │ documente, et le corps de vente la reconvertit. Mais la borne          │
  // │ affichée, la ligne « Remise » et le total sont, eux, en devise de     │
  // │ FACTURE. Relevé à l'écran, facture en CDF sur un établissement dont   │
  // │ la principale est le dollar : « Au plus 2 581 520 FC », le caissier   │
  // │ tape 1 000 000 en croyant offrir un million de francs, et le total    │
  // │ tombe à ZÉRO. Il vient d'offrir la vente entière.                     │
  // │                                                                      │
  // │ Le champ parle donc désormais la même langue que sa propre borne.     │
  // └──────────────────────────────────────────────────────────────────────┘
  // Les devises de l'établissement : la même liste que l'affichage converti
  // du comptoir. Annoncer dans une monnaie qu'il ne tient pas n'aurait aucun
  // taux à appliquer.
  // La principale en TÊTE : c'est la devise de facturation, donc le défaut,
  // et l'ordre dit lequel des deux chiffres est le prix.
  // La même liste que l'affichage converti du comptoir : les devises de
  // l'établissement, principale en tête. Annoncer dans une monnaie qu'il ne
  // tient pas n'aurait aucun taux à appliquer.
  const monnaie = useMonnaie();
  const devisesDeLEtablissement = devisesAffichables(monnaie);

  const versFacture = (montant: number) =>
    panier.devises.convertMoney(montant, panier.devises.primary, panier.deviseFacture);
  const versPrincipale = (montant: number) =>
    panier.devises.convertMoney(montant, panier.deviseFacture, panier.devises.primary);

  // Le texte tapé vit à part de l'état : une saisie au-delà du plafond est
  // RABAISSÉE par le réducteur, et un champ contrôlé de React Native ne
  // réécrit pas son texte natif quand la valeur bornée ne change plus d'un
  // rendu à l'autre. Sans cet accord explicite, le champ affichait encore
  // « 1000000 » pendant que la vente appliquait le plafond.
  const [texteRemise, setTexteRemise] = useState("");
  // ⚠ `lireNombre` et non `Number(x.replace(",", "."))` : « 12 500 » donnait
  //   `NaN`, ramené à zéro, et la remise disparaissait du total sans un mot.
  //   Une saisie refusée n'applique AUCUNE remise, et le DIT sous le champ.
  const remiseLue = lireNombre(texteRemise);
  const refusRemise = remiseLue.ok
    ? undefined
    : remiseLue.motif === "negatif"
      ? "Une remise ne peut pas être négative."
      : "Montant illisible : écrivez par exemple 12 500 ou 12,5.";
  const deviseTexte = useRef(panier.deviseFacture);
  useEffect(() => {
    const lu = lireNombre(texteRemise);
    const saisi = lu.ok ? lu.valeur ?? 0 : 0;

    // La devise de facture a changé depuis la saisie : le nombre tapé désigne
    // maintenant autre chose que ce que son étiquette annonce. On le réécrit.
    if (deviseTexte.current !== panier.deviseFacture) {
      deviseTexte.current = panier.deviseFacture;
      const applique = versFacture(panier.etat.remiseGlobale);
      setTexteRemise(applique > 0 ? String(applique) : "");
      return;
    }

    // Sinon on ne réécrit QUE si la borne a mordu, et la comparaison se fait en
    // devise PRINCIPALE, là où la remise vit. Comparer en devise de facture
    // ferait passer un aller-retour de conversion pour un plafonnement :
    // 1 000 000 FC valent 434,78 $ arrondis, qui revalent 999 994 FC, et le
    // champ se réécrirait pour six francs sur un million.
    const saisiPrincipale = versPrincipale(saisi);
    if (panier.etat.remiseGlobale < saisiPrincipale - 0.005) {
      setTexteRemise(String(versFacture(panier.etat.remiseGlobale)));
    }
    // `texteRemise` n'entre pas dans les dépendances : c'est lui qu'on corrige,
    // et l'y mettre relancerait l'effet sur sa propre écriture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panier.etat.remiseGlobale, panier.deviseFacture]);

  const ranger = async (label: string) => {
    if (verrouAttente.current) return;
    verrouAttente.current = true;
    try {
      const session = await sessionOuverte();
      await mettreEnAttente({
        etat: panier.etat,
        label,
        registerSessionId: session?.id ?? null,
        // Le montant est rangé TEL QUEL, pour que la liste dise quelque chose.
        // Il est indicatif : la reprise recalcule tout depuis le catalogue du
        // jour, prix compris.
        totalAmount: String(panier.totaux.totalFacture),
        totalCurrency: panier.deviseFacture,
      });
      panier.envoyer({ type: "vider" });
      setEtiquette(null);
      // ⚠ PAS `router.replace("/vendre")` : depuis `/pos/panier`, il
      // REMPLAÇAIT l'écran du comptoir par une seconde coquille d'onglets, et
      // le retour d'Android y remontait. `allerALaSection` dépile jusqu'à la
      // coquille existante. Le panneau, lui, est déjà sur le comptoir.
      if (mode === "ecran") allerALaSection("/vendre", chemin);
    } finally {
      verrouAttente.current = false;
    }
  };

  const ligne = enEdition !== null ? lignes[enEdition] : null;
  const plafondRemise = plafondRemiseLigne(snapshot?.organization?.max_sale_discount_percent);

  /**
   * La barre du bas vit dans le `pied` de `Screen`, et ce n'est pas cosmétique.
   *
   * ┌──────────────────────────────────────────────────────────────────────────┐
   * │ ELLE PORTE UN CHAMP DE SAISIE, ET ELLE ÉTAIT HORS DU CLAVIER.           │
   * │                                                                          │
   * │ Écrite en `absolute`, elle vivait hors du `KeyboardAvoidingView` de      │
   * │ `Screen` : clavier ouvert, « Remise sur le total » restait dessous.      │
   * │ C'est mot pour mot ce que la docstring de `ScreenProps.pied` annonce -   │
   * │ « une barre d'action qui reste sous un clavier ouvert n'est pas une      │
   * │ barre d'action ».                                                        │
   * │                                                                          │
   * │ Elle obligeait en outre la liste à réserver sa hauteur à la main         │
   * │ (`pb-56`, deux cent vingt-quatre points devinés), un nombre qui se       │
   * │ périme au premier bouton ajouté et dont l'oubli cache la dernière ligne. │
   * │ Frère du défilement, la liste se réduit d'elle-même.                     │
   * └──────────────────────────────────────────────────────────────────────────┘
   */
  const barreDuPanier = (
    <View>
            <Recapitulatif />

            <Pressable
              onPress={() => setRemiseOuverte((v) => !v)}
              className="mt-1 flex-row items-center gap-1"
              style={{ minHeight: cible }}
              accessibilityLabel="Remise sur le total"
            >
              <Icon name={remiseOuverte ? "ChevronUp" : "Tag"} size={15} color="mutedForeground" />
              <Text variant="bodySmall" className="text-muted-foreground">
                Remise sur le total
              </Text>
            </Pressable>

            {remiseOuverte ? (
              <View className="pb-2">
                <FormField
                  label={`Remise (${panier.deviseFacture})`}
                  hint={`Au plus ${panier.argent(versFacture(panier.totaux.remiseGlobaleMax))}`}
                  error={refusRemise}
                >
                  <Input
                    value={texteRemise}
                    onChangeText={(v) => {
                      setTexteRemise(v);
                      // Saisi en devise de FACTURE, rangé en principale : c'est
                      // dans cette devise que le noyau totalise et que le corps
                      // de vente reconvertit.
                      const lu = lireNombre(v);
                      panier.envoyer({
                        type: "remiseGlobale",
                        montant: versPrincipale(lu.ok ? lu.valeur ?? 0 : 0),
                      });
                    }}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    invalid={refusRemise !== undefined}
                  />
                </FormField>
              </View>
            ) : null}

            {/* CE QUI FERME L'ENCAISSEMENT SE DIT, ET SE DIT ICI. Un bouton
                grisé sans motif est un cul-de-sac : le caissier appuie, rien
                ne se passe, et il ne sait ni pourquoi ni quoi faire. La
                phrase nomme l'article ET la sortie - la proforma. */}
            {panier.ruptures.length > 0 ? (
              <View className="mb-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3">
                <View className="flex-row items-center gap-1.5">
                  <Icon name="AlertCircle" size={15} color="destructive" />
                  <Text variant="bodySmall" className="flex-1 font-sans-medium text-destructive">
                    {/* Stock OU inventaire : chaque phrase dit laquelle. */}
                    {`${pluriel(panier.ruptures.length, "ligne", "lignes")} ${accord(
                      panier.ruptures.length,
                      "ne s'encaisse pas",
                      "ne s'encaissent pas"
                    )}`}
                  </Text>
                </View>
                {panier.ruptures.slice(0, 3).map((motif) => (
                  <Text key={motif} variant="caption" className="mt-1 text-destructive">
                    {motif}
                  </Text>
                ))}
                <Text variant="caption" className="mt-1.5 text-muted-foreground">
                  Vous ne pouvez pas encaisser, mais vous pouvez remettre une
                  proforma au client.
                </Text>
              </View>
            ) : null}

            <View className="mb-2">
              <Button
                variant="ghost"
                onPress={() => setEtiquette(etiquetteParDefaut(panier.etat))}
                fullWidth
              >
                Mettre en attente
              </Button>
            </View>

            <View className="flex-row gap-3">
              <View className="flex-1">
                {/* La proforma ne dépend JAMAIS du stock : c'est précisément
                    le document qui existe pour le cas où il manque. */}
                <Button
                  variant="secondary"
                  onPress={() => void sortirProforma()}
                  loading={proformaEnCours}
                  disabled={lignes.length === 0}
                  fullWidth
                >
                  Proforma
                </Button>
              </View>
              <View className="flex-1">
                <Button
                  onPress={() => (onEncaisser ? onEncaisser() : setEncaissement(true))}
                  disabled={panier.ruptures.length > 0}
                  fullWidth
                >
                  Encaisser
                </Button>
              </View>
            </View>
    </View>
  );

  const listeDesLignes = (
    <FlatList
      data={lignes}
      keyExtractor={(l, i) => `${l.product.id}-${i}`}
      className={mode === "panneau" ? "flex-1" : undefined}
      contentContainerClassName={mode === "panneau" ? "px-3 pt-1" : "pt-2"}
      ItemSeparatorComponent={() => <Divider />}
      renderItem={({ item, index }) => (
        <LigneArticle
          ligne={item}
          montant={panier.argent(
            panier.devises.convertMoney(
              lineGross(item), panier.devises.primary, panier.deviseFacture
            )
          )}
          onPress={() => setEnEdition(index)}
        />
      )}
    />
  );

  const boutonVider =
    lignes.length > 0 ? (
      <Pressable
        onPress={() => panier.envoyer({ type: "vider" })}
        haptic="warning"
        className="justify-center rounded-full px-3 active:bg-muted"
        style={{ height: cible }}
        accessibilityLabel="Vider le panier"
      >
        <Text variant="bodySmall" className="text-destructive">
          Vider
        </Text>
      </Pressable>
    ) : null;

  // Ce qui s'ouvre PAR-DESSUS le panier : les mêmes dans les deux formes.
  const surcouches = (
    <>
      {/* Rendue CONDITIONNELLEMENT : chaque ouverture est un montage, donc un
          formulaire vierge. */}
      {encaissement ? (
        <FeuilleEncaissement
          onFermer={() => setEncaissement(false)}
          // Sur le panier plein écran d'un téléphone, « Nouvelle vente » ramène
          // au comptoir : sans cela, le caissier resterait devant un panier
          // vide. `allerALaSection` et non `router.replace` : voir `ranger`.
          onVenteTerminee={
            mode === "ecran" ? () => allerALaSection("/vendre", chemin) : undefined
          }
        />
      ) : null}

      <BoiteEtiquette
        valeur={etiquette}
        onChange={setEtiquette}
        onValider={() => etiquette !== null && void ranger(etiquette)}
        onFermer={() => setEtiquette(null)}
      />

      <SelecteurQuantite
        article={ligne?.product ?? null}
        visible={enEdition !== null}
        onFermer={() => setEnEdition(null)}
        initiale={
          ligne
            ? { packages: ligne.packageQuantity, loose: looseQuantityOf(ligne) }
            : undefined
        }
        scellesDisponibles={ligne?.product.stock_packages}
        vracDisponible={ligne?.product.stock_loose}
        devises={devisesDeLEtablissement}
        deviseFacture={panier.deviseFacture}
        deviseInitiale={ligne?.priceCurrency}
        // `verifierModification` retire la ligne éditée de son propre
        // contrôle : `verifier` la compterait contre elle-même. Le stock et
        // l'inventaire ne ferment plus la correction, ils se DISENT
        // (`avertirModification`) et fermeront l'encaissement.
        verifier={(saisie: Saisie) =>
          enEdition === null ? null : panier.verifierModification(enEdition, saisie)
        }
        avertir={(saisie: Saisie) =>
          enEdition === null ? null : panier.avertirModification(enEdition, saisie)
        }
        libelleValider="Mettre à jour"
        // La remise par ligne, sous le plafond DU JOUR (instantané de session).
        remise={ligne ? { initiale: ligne.discount_percentage, plafond: plafondRemise } : undefined}
        onRetirer={() => {
          if (enEdition === null) return;
          panier.envoyer({ type: "retirer", index: enEdition });
          setEnEdition(null);
        }}
        onValider={(saisie: Saisie, devise?: string, remise?: number) => {
          if (enEdition === null) return;
          panier.envoyer({ type: "modifier", index: enEdition, saisie, devise });
          if (remise !== undefined) {
            panier.envoyer({ type: "remiseLigne", index: enEdition, pourcentage: remise, plafond: plafondRemise });
          }
          setEnEdition(null);
        }}
      />
    </>
  );

  if (mode === "panneau") {
    // ┌──────────────────────────────────────────────────────────────────────┐
    // │ LE PANNEAU : EN-TÊTE, LIGNES, PUIS LA BARRE, TOUJOURS EN BAS.       │
    // │                                                                      │
    // │ Il vit dans l'écran du comptoir, dont `Screen` porte déjà            │
    // │ l'évitement du clavier et la marge du bas (la scène d'un onglet la   │
    // │ prend quand la barre d'onglets n'est pas rendue) : rien à y ajouter, │
    // │ sinon la marge compterait deux fois. Ni flèche de retour ni « Retour │
    // │ au comptoir » : on y est déjà.                                       │
    // └──────────────────────────────────────────────────────────────────────┘
    return (
      <View className="flex-1">
        <View className="flex-row items-center gap-2 border-b border-border px-4 py-1.5">
          <Text variant="h4" className="flex-1">
            Panier
          </Text>
          {boutonVider}
        </View>
        {lignes.length === 0 ? (
          <EmptyState
            icon="ShoppingCart"
            title="Panier vide"
            message="Touchez un article de la grille pour l'ajouter."
          />
        ) : (
          listeDesLignes
        )}
        {lignes.length > 0 ? (
          <View className="border-t border-border px-4 pb-3 pt-2">{barreDuPanier}</View>
        ) : null}
        {surcouches}
      </View>
    );
  }

  return (
    <Screen pied={lignes.length > 0 ? barreDuPanier : null}>
      <View className="flex-row items-center gap-2 pt-2">
        <Pressable
          onPress={() => router.back()}
          className="items-center justify-center rounded-full active:bg-muted"
          style={{ width: cible, height: cible }}
          accessibilityLabel="Retour au comptoir"
        >
          <Icon name="ArrowLeft" size={24} />
        </Pressable>
        <Text variant="h4" className="flex-1">
          Panier
        </Text>
        {boutonVider}
      </View>

      {lignes.length === 0 ? (
        <EmptyState
          icon="ShoppingCart"
          title="Panier vide"
          message="Choisissez des articles dans la grille du comptoir."
          action={{ label: "Retour au comptoir", onPress: () => router.back() }}
        />
      ) : (
        listeDesLignes
      )}

      {surcouches}
    </Screen>
  );
}

/**
 * Nommer le panier qu'on range.
 *
 * Sans étiquette, une liste de trois paniers ne se distingue que par un montant
 * et une heure, et le caissier doit les ouvrir un par un pour retrouver celui
 * du client qui revient. Le nom du client sert de valeur par défaut ; à défaut,
 * l'heure, qui sépare au moins deux paniers rangés à dix minutes d'intervalle.
 */
function BoiteEtiquette({
  valeur,
  onChange,
  onValider,
  onFermer,
}: {
  valeur: string | null;
  onChange: (v: string) => void;
  onValider: () => void;
  onFermer: () => void;
}) {
  /**
   * ⚠ `Dialog`, ET PLUS UNE `Modal` ÉCRITE À LA MAIN.
   *
   * La sienne ne posait AUCUNE zone sûre : centrée, elle s'en tirait tant que
   * son contenu restait court, mais un dialogue assez haut pour remplir
   * l'écran touche les deux bords - c'est le défaut que `dialog.tsx` a déjà
   * corrigé, et qu'on aurait payé une seconde fois ici. En héritant du
   * composant, elle hérite aussi de tout ce qui lui sera ajouté.
   */
  return (
    <Dialog
      ouvert={valeur !== null}
      onFermer={onFermer}
      titre="Mettre en attente"
      description="Le panier sera rangé et le comptoir libéré pour le client suivant."
      actions={
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button variant="ghost" onPress={onFermer} fullWidth>
              Annuler
            </Button>
          </View>
          <View className="flex-1">
            <Button onPress={onValider} fullWidth>
              Ranger
            </Button>
          </View>
        </View>
      }
    >
      <FormField label="Nom du panier">
        <Input
          value={valeur ?? ""}
          onChangeText={onChange}
          placeholder="Client, table, repère…"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={onValider}
        />
      </FormField>
    </Dialog>
  );
}

function LigneArticle({
  ligne,
  montant,
  onPress,
}: {
  ligne: LignePanier;
  montant: string;
  onPress: () => void;
}) {
  const { min: cible } = useCibles();
  const conditionnement = getPackaging(ligne.product);
  const detail = looseQuantityOf(ligne);

  // Ce qui est vendu se lit en CONTENANTS et en unités, jamais par leur somme :
  // « 2 casiers + 3 bouteilles », pas « 27 ». C'est la lecture du rayon.
  const parts: string[] = [];
  if (conditionnement && ligne.packageQuantity > 0) {
    parts.push(
      `${formatUnitQuantity(ligne.packageQuantity, conditionnement.packageWord)}`
    );
  }
  if (detail > 0) {
    const mot = conditionnement?.retailWord ?? ligne.product.unit_name ?? "unité";
    parts.push(`${formatUnitQuantity(detail, mot)}`);
  }

  return (
    <Pressable
      onPress={onPress}
      style={{ minHeight: cible }}
      className="flex-row items-center gap-3 px-1 py-3 active:bg-muted"
    >
      {/* La photo d'abord : au comptoir, on reconnaît un article à son image
          avant de lire son nom. */}
      <VignetteArticle uri={ligne.product.image} />
      <View className="flex-1 pr-3">
        <Text variant="body" numberOfLines={2}>
          {ligne.product.name}
        </Text>
        <Text variant="bodySmall" className="mt-0.5 text-muted-foreground">
          {parts.join(" + ") || `${ligne.quantity}`}
          {ligne.discount_percentage > 0 ? `  ·  -${ligne.discount_percentage} %` : ""}
        </Text>
      </View>
      <Text variant="body">{montant}</Text>
      <Icon name="ChevronRight" size={16} color="mutedForeground" />
    </Pressable>
  );
}

function Recapitulatif() {
  const { totaux, parDevise, argent, devises, deviseFacture } = usePanier();
  const enFacture = (montant: number) =>
    argent(devises.convertMoney(montant, devises.primary, deviseFacture));

  return (
    <View className="gap-1 pb-2">
      {/* ┌──────────────────────────────────────────────────────────────────┐
          │ CE QUI A ÉTÉ ANNONCÉ, DEVISE PAR DEVISE.                        │
          │                                                                  │
          │ Un marchand annonce la farine en francs et le savon importé en   │
          │ dollars : ces deux chiffres sont ceux qu'il a dits au client, et │
          │ ceux qui sortiront sur le ticket. Leur SOMME n'existe dans       │
          │ aucune monnaie - c'est « Total » juste en dessous qui donne la    │
          │ facture, en convertissant chaque ligne au taux de sa devise.     │
          │                                                                  │
          │ Le bloc ne paraît QUE sur une vente réellement mixte : sur une   │
          │ vente d'une seule devise il répéterait le sous-total.            │
          └──────────────────────────────────────────────────────────────────┘ */}
      {parDevise.length > 1 ? (
        <View className="mb-1 rounded-lg bg-muted px-3 py-2">
          <Text variant="caption" className="mb-1 text-muted-foreground">
            Annoncé au client
          </Text>
          {parDevise.map((d) => (
            <Rang
              key={d.currency}
              libelle={d.currency}
              valeur={devises.money(d.total, d.currency)}
            />
          ))}
        </View>
      ) : null}
      <Rang libelle="Sous-total" valeur={enFacture(totaux.sousTotal)} />
      {totaux.remiseLignes > 0 ? (
        <Rang libelle="Remises de ligne" valeur={`- ${enFacture(totaux.remiseLignes)}`} />
      ) : null}
      {totaux.remiseGlobale > 0 ? (
        <Rang libelle="Remise" valeur={`- ${enFacture(totaux.remiseGlobale)}`} />
      ) : null}
      {totaux.taxe > 0 ? <Rang libelle="Taxes" valeur={enFacture(totaux.taxe)} /> : null}
      <View className="mt-1 flex-row items-baseline justify-between">
        <Text variant="body">Total</Text>
        <Text variant="h3">{argent(totaux.totalFacture)}</Text>
      </View>
    </View>
  );
}

function Rang({ libelle, valeur }: { libelle: string; valeur: string }) {
  return (
    <View className="flex-row justify-between">
      <Text variant="bodySmall" className="text-muted-foreground">
        {libelle}
      </Text>
      <Text variant="bodySmall" className="text-muted-foreground">
        {valeur}
      </Text>
    </View>
  );
}
