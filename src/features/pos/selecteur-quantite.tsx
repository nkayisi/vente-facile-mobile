/**
 * Saisie de quantité au comptoir, pour un article vendu au conditionnement.
 *
 * PRINCIPE, repris du back-office : le sélecteur d'unité n'est PAS un filtre
 * exclusif, c'est un sélecteur de FOCUS. Chaque canal garde sa propre valeur et
 * le nombre frappé prend le sens du canal actif. Le caissier tape « 2 » sur
 * Casier, « 3 » sur Bouteille, et obtient « 2 casiers + 3 bouteilles » sans
 * jamais multiplier de tête. Un sélecteur exclusif l'obligerait à saisir 27.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ ON PROPOSE 1, ET LA PREMIÈRE TOUCHE LE REMPLACE.                        │
 * │                                                                          │
 * │ Le champ partait vide, de peur qu'un 1 d'avance se valide par            │
 * │ inadvertance. Il ne fait du tort que s'il fermerait l'encaissement :     │
 * │ dans ce cas seul, rien n'est proposé et le motif s'affiche d'emblée.     │
 * │ Ailleurs, « Ajouter » ajoute 1 d'un appui. La règle est celle du noyau  │
 * │ (`quantiteInitiale`), que le back-office applique aussi.                 │
 * │                                                                          │
 * │ ⚠ L'accumulateur AJOUTE chaque touche à la valeur : sans le drapeau      │
 * │ `remplacer`, taper 2 sur le 1 proposé donnait « 12 », et 2 sur une ligne │
 * │ rouverte à 3 donnait « 32 ».                                             │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * Le composant ne calcule aucune quantité qui partirait telle quelle : il
 * remonte la saisie brute (`packages`, `loose`), exactement ce que
 * `PackagingService.to_base` attend côté serveur.
 *
 * Pavé numérique plutôt que clavier système : le clavier d'Android couvre la
 * moitié basse de l'écran, masque justement le récapitulatif, et sa touche de
 * validation ferme la saisie au lieu d'ajouter au panier. Le pavé garde tout
 * visible et laisse la confirmation au seul endroit qui la déclenche.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, ScrollView, View } from "react-native";

import {
  MIN_QUANTITY,
  formatQuantity,
  formatUnitQuantity,
  getPackaging,
  pluralizeUnit,
  toBaseQuantity,
} from "@vente-facile/core";
import {
  basculerCanal,
  quantiteApresRescan,
  quantiteInitiale,
  quantitePerimee,
  saisieDeQuantite,
  type EtatQuantite,
  type Saisie,
} from "@vente-facile/core/pos";

import { lireNombre } from "@/data/nombres";
import {
  Button,
  Divider,
  formeDeModale,
  Icon,
  Pressable,
  Text,
  useDisposition,
  useMargesSysteme,
  VignetteArticle,
  useCibles,
  debordCompact,
} from "@/ui";
import { libelleAilleurs } from "./ailleurs";
import type { ArticlePos } from "./catalogue";
import { paliersRemise } from "./remise-ligne";
import { AVIS_AUTRE_ARTICLE, inscrireSelecteur } from "./selecteur-actif";
import { frapper as frapperTouche, SEPARATEUR } from "./saisie-quantite";

type Canal = "package" | "retail";

/** Raccourcis : couvrent l'écrasante majorité des ventes au comptoir. */
const RACCOURCIS = [1, 2, 3, 5, 10];

/**
 * Sous cette hauteur de fenêtre, la feuille se resserre : le terminal NB55 fait
 * 640 points de haut, et la feuille entière (en-tête, devise, ligne, raccourcis,
 * pavé, bouton) en demandait près de 700 depuis que les espacements ne sortent
 * plus à 87,5 %. Le nom de l'article passait alors sous la barre d'état.
 *
 * Deux choses cèdent, dans cet ordre : la rangée de raccourcis (le pavé fait la
 * même chose en un appui de plus) et la hauteur des touches, ramenée de la
 * cible du comptoir à la cible minimale. Le reste défile, mais ne se coupe plus.
 */
const HAUTEUR_COURTE = 720;

export interface SelecteurQuantiteProps {
  article: ArticlePos | null;
  visible: boolean;
  onFermer: () => void;
  onValider: (saisie: Saisie, devise?: string, remise?: number) => void;
  /** Saisie déjà présente, pour rouvrir une ligne du panier en édition. */
  initiale?: Saisie;
  /**
   * Les devises dans lesquelles ce prix peut être ANNONCÉ au client.
   *
   * À un seul élément : aucun choix à faire, et la rangée disparaît - un
   * sélecteur à une seule entrée n'est pas un choix, c'est du bruit.
   */
  devises?: string[];
  /** Celle de la facture : le défaut, et la première de la rangée. */
  deviseFacture?: string;
  /** Devise déjà choisie, pour rouvrir une ligne en édition. */
  deviseInitiale?: string;
  /** Contenants encore scellés. `null` : pas de borne connue. */
  scellesDisponibles?: number | null;
  /** Unités hors emballage. `null` : partage inconnu, jamais à lire comme 0. */
  vracDisponible?: number | null;
  /**
   * Refus éventuel de la saisie COURANTE, décidé par l'appelant.
   *
   * Une fonction et non une chaîne : le refus dépend de ce qui est tapé, et
   * seul ce composant tient la saisie en cours. Le paquet reste seul juge -
   * l'appelant lui délègue, il ne réécrit pas la règle.
   *
   * ┌────────────────────────────────────────────────────────────────────────┐
   * │ UN AJOUT REFUSÉ NE DISAIT RIEN.                                       │
   * │                                                                        │
   * │ Ce prop existait déjà et n'avait AUCUN appelant : la grille appelait   │
   * │ `panier.verifier(...)`, jetait le message et sortait. Le caissier      │
   * │ appuyait sur « Ajouter », rien ne se passait, et rien n'expliquait     │
   * │ pourquoi. Seul l'écran de scan affichait le motif.                     │
   * └────────────────────────────────────────────────────────────────────────┘
   */
  verifier?: (saisie: Saisie) => string | null;
  /**
   * Ce que le stock ne couvre pas, SANS fermer le bouton.
   *
   * Deux props et non une, parce que ce sont deux décisions différentes : un
   * refus ferme la saisie, un avertissement la laisse passer. Depuis que la
   * rupture n'est plus un refus, la taire complètement ferait composer un
   * panier dont le caissier ne découvrirait l'impasse qu'au moment d'encaisser,
   * client devant lui.
   */
  avertir?: (saisie: Saisie) => string | null;
  libelleValider?: string;
  /** Retrait de la ligne, proposé en édition. */
  onRetirer?: () => void;
  /**
   * Remise sur la ligne, en POURCENTAGE, proposée en édition (lot L12).
   *
   * ⚠ Des PALIERS, pas un champ : le pavé numérique du sélecteur tape déjà la
   *   quantité, et un second champ qui lui disputerait le clavier ferait
   *   écrire une quantité dans la remise. Le plafond est celui du marchand ;
   *   nul ou absent, la rangée n'apparaît pas.
   */
  remise?: { initiale: number; plafond: number };
}

export function SelecteurQuantite({
  article,
  visible,
  onFermer,
  onValider,
  initiale,
  devises = [],
  deviseFacture,
  deviseInitiale,
  scellesDisponibles,
  vracDisponible,
  verifier,
  avertir,
  libelleValider = "Ajouter",
  onRetirer,
  remise,
}: SelecteurQuantiteProps) {
  const c = useCibles();
  const conditionnement = article ? getPackaging(article) : null;
  const [canal, setCanal] = useState<Canal>("retail");
  const [contenants, setContenants] = useState("");
  const [detail, setDetail] = useState("");
  /** Ce que la borne de saisie refuse, et pourquoi. Effacé à la frappe suivante. */
  const [borne, setBorne] = useState<string | null>(null);
  const [devise, setDevise] = useState<string | undefined>(undefined);
  const [remiseChoisie, setRemiseChoisie] = useState(0);
  /** La quantité affichée vient de nous ; elle suit le canal tant qu'on n'y touche pas. */
  const [proposee, setProposee] = useState(false);
  /** Pourquoi rien n'est proposé : ce que 1 ouvrirait comme motif de fermer l'encaissement. */
  const [motifVide, setMotifVide] = useState<string | null>(null);
  /** La prochaine touche REMPLACE la valeur au lieu de s'y ajouter. */
  const [remplacer, setRemplacer] = useState(false);
  /** Un AUTRE article a été scanné pendant la saisie : le dire, ne rien changer. */
  const [avisScan, setAvisScan] = useState<string | null>(null);

  /** Le motif qu'un « 1 » dans ce canal ouvrirait : refus, verrou, stock. */
  const alerteSiUn = (c: Canal): string | null => {
    const un: Saisie = { packages: c === "package" ? 1 : 0, loose: c === "retail" ? 1 : 0 };
    return verifier?.(un) ?? avertir?.(un) ?? null;
  };

  const appliquer = (e: EtatQuantite) => {
    setCanal(e.canal);
    setContenants(saisieDeQuantite(e.packages));
    setDetail(saisieDeQuantite(e.loose));
    setProposee(e.proposee);
    setMotifVide(e.motifVide);
    setRemplacer(true);
  };

  // Réinitialisation à chaque ouverture : un reliquat de la saisie précédente
  // se fait valider sans être relu.
  useEffect(() => {
    if (!visible) return;
    // Un article vendu uniquement en gros ouvre sur son canal, sinon le premier
    // chiffre frappé partirait au détail, qui lui est interdit ; une ligne
    // rouverte, sur le canal qu'elle emploie.
    appliquer(
      quantiteInitiale({
        packaging: conditionnement,
        initiale:
          initiale && (initiale.packages > 0 || initiale.loose > 0) ? initiale : null,
        alerteSiUn,
      })
    );
    setBorne(null);
    setAvisScan(null);
    setDevise(deviseInitiale);
    setRemiseChoisie(remise?.initiale ?? 0);
    // `conditionnement` se reconstruit à chaque rendu : c'est l'article qui
    // détermine la remise à zéro, pas l'objet dérivé.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, article?.id]);

  // `lireNombre` et non `Number()` : c'est le lecteur des onze autres écrans de
  // quantité, il accepte la virgule et les espaces de milliers, et il DIT
  // pourquoi il refuse. `Number("0,5")` rend `NaN`, que le `|| 0` d'avant
  // transformait en zéro - donc en « aucune quantité », en silence.
  const saisie: Saisie = useMemo(() => {
    const lu = (v: string) => {
      const r = lireNombre(v);
      return r.ok ? (r.valeur ?? 0) : 0;
    };
    return {
      packages: conditionnement ? lu(contenants) : 0,
      loose: lu(detail),
    };
  }, [conditionnement, contenants, detail]);

  /**
   * Le lecteur de codes, pendant que la saisie est ouverte (le web :
   * `lib/pos/rescan.ts`). Le MÊME article scanné de nouveau ajoute 1 au canal
   * actif - scanner deux fois donne 2 ; un autre est refusé avec un avis, et
   * la saisie en cours n'est pas touchée.
   *
   * Les gestes lisent l'état COURANT par une référence, mise à jour après
   * chaque rendu : l'inscription, elle, ne se refait qu'à l'ouverture.
   */
  const gestesScan = useRef({ ajouterUn: () => {}, signalerAutre: () => {} });
  useEffect(() => {
    gestesScan.current = {
      ajouterUn: () => {
        const valeur = canal === "package" ? saisie.packages : saisie.loose;
        const suivante = saisieDeQuantite(quantiteApresRescan(valeur));
        setBorne(null);
        setAvisScan(null);
        setProposee(false);
        setMotifVide(null);
        setRemplacer(false);
        if (canal === "package") setContenants(suivante);
        else setDetail(suivante);
      },
      signalerAutre: () => setAvisScan(AVIS_AUTRE_ARTICLE),
    };
  });
  useEffect(() => {
    if (!visible || !article) return;
    return inscrireSelecteur({
      article: { barcode: article.barcode, sku: article.sku },
      ajouterUn: () => gestesScan.current.ajouterUn(),
      signalerAutre: () => gestesScan.current.signalerAutre(),
    });
  }, [visible, article]);

  // ⚠ AVANT le retour anticipé : un hook appelé conditionnellement change
  // l'ordre des hooks d'un rendu à l'autre.
  const marges = useMargesSysteme();
  // Sur une tablette, le sélecteur se pose au CENTRE, comme toute feuille
  // (`ui/sheet.tsx`) : monté du bas sur 1 920 points, son pavé numérique
  // aurait des touches de six cents points de large.
  const disposition = useDisposition();
  const dialogue = formeDeModale(disposition.classe) === "dialogue";
  const court = disposition.fenetre.hauteur < HAUTEUR_COURTE;

  if (!article) return null;

  const valeurCourante = canal === "package" ? contenants : detail;
  /** La saisie devient celle du caissier : proposition, motif et remplacement tombent. */
  const poser = (v: string) => {
    setBorne(null);
    setAvisScan(null);
    setProposee(false);
    setMotifVide(null);
    setRemplacer(false);
    return canal === "package" ? setContenants(v) : setDetail(v);
  };

  /**
   * Accumulateur : chaque touche ajoute un chiffre, comme une caisse - sauf la
   * première après l'ouverture ou une bascule de canal, qui remplace la valeur.
   */
  const frapper = (touche: string) => {
    const r = frapperTouche(remplacer ? "" : valeurCourante, touche);
    if (r.ok) return poser(r.valeur);
    if (r.motif) setBorne(r.motif);
  };
  const effacer = () => poser(remplacer ? "" : valeurCourante.slice(0, -1));
  const raccourci = (n: number) => poser(String(n));
  const choisirCanal = (c: Canal) => {
    if (c === canal) return;
    setAvisScan(null);
    // ⚠ Une proposition intacte SUIT le canal : « 1 bouteille » proposée ne
    // doit pas rester sous les « 2 casiers » tapés ensuite.
    appliquer(
      basculerCanal(
        { canal, packages: saisie.packages, loose: saisie.loose, proposee, motifVide },
        c,
        alerteSiUn
      )
    );
  };

  // `toBaseQuantity` du noyau, qui quantise : l'arithmétique écrite à la main
  // ici sortait `2 * 24 + 0,3` à `48.300000000000004`, et ce nombre s'affichait.
  const totalDetail = toBaseQuantity(conditionnement, saisie.packages, saisie.loose);
  // ⚠ `< 1` ÉTAIT LE BLOCAGE LE PLUS SOURNOIS : même avec un pavé décimal,
  // « 0,5 » serait resté refusé comme « rien ». Le seuil est celui du serveur,
  // `MinValueValidator(Decimal('0.001'))`.
  const rien = totalDetail < MIN_QUANTITY;

  // Une saisie vide n'est pas un refus : afficher « indiquez une quantité » en
  // rouge dès l'ouverture ferait crier l'écran avant la moindre frappe.
  // La borne de SAISIE prime : elle désigne la touche que le caissier vient
  // d'appuyer, là où `verifier` parle du stock. Afficher le stock pendant qu'on
  // refuse une frappe ferait chercher le défaut au mauvais endroit.
  const refus = borne ?? (rien ? null : (verifier?.(saisie) ?? null));
  // L'avertissement ne paraît que s'il n'y a pas déjà un refus : deux encadrés
  // rouges pour un seul article feraient croire à deux problèmes.
  const alerte = rien || refus ? null : (avertir?.(saisie) ?? null);
  // Rien n'est proposé : on dit pourquoi avant la moindre frappe.
  const motifAffiche = rien && !refus ? motifVide : null;

  const motDetail = conditionnement?.retailWord ?? article.unit_name ?? "unité";
  const motContenant = conditionnement?.packageWord ?? "contenant";

  return (
    <Modal
      visible={visible}
      transparent
      animationType={dialogue ? "fade" : "slide"}
      onRequestClose={onFermer}
      // Voir `ui/sheet.tsx` : inertes tant que le bord-à-bord est actif, mais
      // il l'est par un drapeau Gradle que ce dépôt ne garde pas.
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Pressable
        className={
          dialogue
            ? "flex-1 items-center justify-center bg-foreground/50 px-6"
            : "flex-1 justify-end bg-foreground/50"
        }
        // Au centre, la carte peut toucher les deux bords : la zone sûre se
        // prend en haut ET en bas, par la main unique.
        style={
          dialogue
            ? { paddingTop: marges.haut + 16, paddingBottom: marges.bas + 16 }
            : { paddingTop: marges.haut + 8 }
        }
        onPress={onFermer}
        haptic="none"
        accessibilityLabel="Fermer"
      >
        {/* Le contenu absorbe le geste : toucher la feuille ne la ferme pas. */}
        {/* ⚠ `pb-6` NE SUFFIT PAS SUR UNE BARRE À TROIS BOUTONS. Vingt-quatre
            points couvrent une poignée gestuelle ; une barre à trois boutons en
            fait quarante-huit, et le bouton « Ajouter » passait dessous. Une
            modale est rendue hors de l'arbre de `Screen` : personne ne pose sa
            zone sûre à sa place, elle la prend par la main unique. */}
        <Pressable
          onPress={() => {}}
          haptic="none"
          className={dialogue ? "w-full rounded-3xl bg-card" : "rounded-t-3xl bg-card"}
          // Au centre, la largeur d'un pavé de caisse : trois touches de
          // cent vingt points, la cible du comptoir, et pas davantage.
          style={
            dialogue
              ? { maxWidth: 440, paddingBottom: 24, flexShrink: 1 }
              : { paddingBottom: Math.max(marges.bas, 24), flexShrink: 1 }
          }
        >
          {dialogue ? (
            <View className="h-5" />
          ) : (
            <View className="items-center py-3">
              <View className="h-1 w-10 rounded-full bg-border" />
            </View>
          )}

          <View className="flex-row items-center gap-3 px-5">
            {/* La photo confirme d'un coup d'oeil qu'on saisit le bon article,
                surtout après un scan. */}
            <VignetteArticle uri={article.image} taille="md" />
            <View className="min-w-0 flex-1">
              <Text variant="h3" numberOfLines={2}>
                {article.name}
              </Text>
              <Text variant="muted" className="mt-1">
                {conditionnement
                  ? `${motContenant} de ${formatUnitQuantity(conditionnement.factor, motDetail)}`
                  : motDetail}
              </Text>
            </View>
          </View>

          {/* ⚠ LE CORPS DÉFILE, L'EN-TÊTE ET LE PIED RESTENT. Une alerte de stock,
              un refus et l'avis d'un scan s'ajoutent au contenu : sans défilement,
              la feuille poussait le nom de l'article hors de l'écran. `flexShrink`
              est porteur, comme dans `ui/sheet.tsx` : par défaut React Native ne
              comprime rien. */}
          <ScrollView
            style={{ flexShrink: 1 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {conditionnement ? (
              <View className="mt-4 flex-row gap-3 px-5">
                <Onglet
                  actif={canal === "package"}
                  titre={pluralizeUnit(motContenant, saisie.packages || 2)}
                  valeur={contenants}
                  onPress={() => choisirCanal("package")}
                />
                {!conditionnement.packageOnly ? (
                  <Onglet
                    actif={canal === "retail"}
                    titre={pluralizeUnit(motDetail, saisie.loose || 2)}
                    valeur={detail}
                    onPress={() => choisirCanal("retail")}
                  />
                ) : null}
              </View>
            ) : null}

            {/* ┌────────────────────────────────────────────────────────────┐
                │ LA DEVISE D'ANNONCE DE CETTE LIGNE.                        │
                │                                                            │
                │ Un marchand dont le catalogue est tenu en dollars annonce  │
                │ certains articles en francs. Le prix converti s'affiche    │
                │ sous la rangée : c'est le chiffre qu'il dira au client, et │
                │ celui qui sortira sur le ticket.                           │
                │                                                            │
                │ La rangée ne paraît QUE s'il y a un choix à faire. Un      │
                │ sélecteur à une seule entrée n'est pas un choix.           │
                └────────────────────────────────────────────────────────────┘ */}
            {devises.length > 1 ? (
              <View className="mt-4 flex-row flex-wrap items-center gap-2 px-5">
                <Text variant="bodySmall" className="text-muted-foreground">
                  Annoncer en
                </Text>
                {devises.map((code) => {
                  const actif = (devise ?? deviseFacture) === code;
                  return (
                    <Pressable
                      key={code}
                      onPress={() => setDevise(code === deviseFacture ? undefined : code)}
                      hitSlop={debordCompact(c)}
                      style={{ height: c.compacte }}
                      className={`justify-center rounded-full border px-3 ${
                        actif ? "border-primary bg-primary/10" : "border-border"
                      }`}
                      accessibilityLabel={`Annoncer ce prix en ${code}`}
                      accessibilityState={{ selected: actif }}
                    >
                      <Text
                        variant="bodySmall"
                        className={actif ? "text-primary" : "text-muted-foreground"}
                      >
                        {code}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {/* Sur une fenêtre courte, le libellé passe à côté de la valeur : une
                ligne de moins, et c'est ce qui laisse la dernière rangée du pavé
                à l'écran sans défiler sur le terminal NB55. */}
            <View
              className={`mx-5 rounded-xl bg-muted px-4 ${
                court ? "mt-3 flex-row items-center justify-between gap-3 py-2" : "mt-4 py-3"
              }`}
            >
              <Text variant="bodySmall" className="text-muted-foreground">
                Cette ligne
              </Text>
              <View className={court ? "min-w-0 shrink items-end" : undefined}>
                <Text variant="h3" className={court ? undefined : "mt-0.5"}>
                  {resume(saisie, conditionnement, motContenant, motDetail)}
                </Text>
                {conditionnement && totalDetail > 0 ? (
                  <Text variant="bodySmall" className="mt-0.5 text-muted-foreground">
                    soit {formatUnitQuantity(totalDetail, motDetail)} au total
                  </Text>
                ) : null}
              </View>
            </View>

            <Disponibilite
              conditionnement={!!conditionnement}
              scelles={scellesDisponibles}
              vrac={vracDisponible}
              motContenant={motContenant}
              motDetail={motDetail}
            />
            {quantitePerimee(article) > 0 ? (
              <Text variant="bodySmall" numeric className="mt-1 px-5 text-destructive">
                Périmé : {formatUnitQuantity(quantitePerimee(article), motDetail)}
              </Text>
            ) : null}
            {libelleAilleurs(article.ailleurs, motDetail) ? (
              <Text variant="caption" className="mt-1 px-5 text-muted-foreground">
                {libelleAilleurs(article.ailleurs, motDetail)}
              </Text>
            ) : null}

            {avisScan ? (
              <View
                className="mx-5 mt-3 flex-row items-start gap-2 rounded-xl bg-warning/10 px-4 py-3"
                accessibilityLiveRegion="polite"
              >
                <Icon name="ion:barcode-outline" size={18} color="warning" />
                <Text variant="bodySmall" className="flex-1 text-warning">
                  {avisScan}
                </Text>
              </View>
            ) : null}

            {refus ? (
              <View className="mx-5 mt-3 flex-row items-start gap-2 rounded-xl bg-destructive/10 px-4 py-3">
                <Icon name="AlertCircle" size={18} color="destructive" />
                <Text variant="bodySmall" className="flex-1 text-destructive">
                  {refus}
                </Text>
              </View>
            ) : null}

            {motifAffiche ? (
              <View className="mx-5 mt-3 flex-row items-start gap-2 rounded-xl bg-warning/10 px-4 py-3">
                <Icon name="AlertTriangle" size={18} color="warning" />
                <View className="flex-1">
                  <Text variant="bodySmall" className="text-warning">
                    {motifAffiche}
                  </Text>
                  <Text variant="caption" className="mt-0.5 text-muted-foreground">
                    {"Rien n'est proposé : tapez une quantité pour l'ajouter quand même, "}
                    {"la vente ne pourra pas être encaissée."}
                  </Text>
                </View>
              </View>
            ) : null}

            {alerte ? (
              <View className="mx-5 mt-3 flex-row items-start gap-2 rounded-xl bg-warning/10 px-4 py-3">
                <Icon name="AlertTriangle" size={18} color="warning" />
                <View className="flex-1">
                  <Text variant="bodySmall" className="text-warning">
                    {alerte}
                  </Text>
                  <Text variant="caption" className="mt-0.5 text-muted-foreground">
                    {"Vous pouvez l'ajouter pour chiffrer une proforma, mais la "}
                    {"vente ne pourra pas être encaissée."}
                  </Text>
                </View>
              </View>
            ) : null}

            {court ? null : (
              <View className="mt-4 flex-row gap-2 px-5">
                {RACCOURCIS.map((n) => (
                  <Pressable
                    key={n}
                    onPress={() => raccourci(n)}
                    style={{ minHeight: c.min }}
                    className="flex-1 items-center justify-center rounded-lg border border-border active:bg-muted"
                    accessibilityLabel={`Mettre ${n}`}
                  >
                    <Text variant="body">{n}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            <Clavier
              onChiffre={frapper}
              onEffacer={effacer}
              onVider={() => poser("")}
              court={court}
            />

            {remise && remise.plafond > 0 ? (
              <View className="mt-2 px-5">
                <Text variant="caption" className="mb-1 text-muted-foreground">
                  {`Remise sur la ligne (au plus ${remise.plafond} %)`}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {[0, ...paliersRemise(remise.plafond)].map((p) => (
                    <Pressable
                      key={p}
                      onPress={() => setRemiseChoisie(p)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: remiseChoisie === p }}
                      accessibilityLabel={p === 0 ? "Aucune remise" : `Remise de ${p} pour cent`}
                      style={{ minHeight: c.min, minWidth: c.pos }}
                      className={`items-center justify-center rounded-lg border px-3 ${
                        remiseChoisie === p ? "border-primary bg-primary/10" : "border-border"
                      }`}
                    >
                      <Text variant="body" className={remiseChoisie === p ? "text-primary" : undefined}>
                        {p === 0 ? "Aucune" : `-${p} %`}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

          </ScrollView>

          <View className="mt-1"><Divider /></View>

          <View className="flex-row gap-3 px-5 pt-4">
            {onRetirer ? (
              <View className="flex-1">
                <Button variant="ghost" size="pos" onPress={onRetirer} fullWidth>
                  Retirer
                </Button>
              </View>
            ) : null}
            <View className="flex-1">
              <Button
                onPress={() => onValider(saisie, devise, remise ? remiseChoisie : undefined)}
                disabled={rien || !!refus}
                size="pos"
                fullWidth
              >
                {libelleValider}
              </Button>
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Onglet de canal : porte sa valeur, pour qu'on voie les deux d'un coup d'œil. */
function Onglet({
  actif,
  titre,
  valeur,
  onPress,
}: {
  actif: boolean;
  titre: string;
  valeur: string;
  onPress: () => void;
}) {
  const { pos } = useCibles();
  return (
    <Pressable
      onPress={onPress}
      style={{ minHeight: pos }}
      className={`flex-1 rounded-xl border px-3 py-2 ${
        actif ? "border-primary bg-primary/10" : "border-border"
      }`}
      accessibilityLabel={`Saisir en ${titre}`}
      accessibilityState={{ selected: actif }}
    >
      <Text variant="bodySmall" className={actif ? "text-primary" : "text-muted-foreground"}>
        {titre}
      </Text>
      <Text variant="h3" className={actif ? "text-primary" : undefined}>
        {valeur || "0"}
      </Text>
    </Pressable>
  );
}

function Disponibilite({
  conditionnement,
  scelles,
  vrac,
  motContenant,
  motDetail,
}: {
  conditionnement: boolean;
  scelles?: number | null;
  vrac?: number | null;
  motContenant: string;
  motDetail: string;
}) {
  // `null` ne se lit JAMAIS comme zéro : il signifie « pas de borne connue ».
  // Afficher « 0 disponible » sur une donnée absente ferait refuser des ventes
  // possibles, et le caissier n'aurait aucun moyen de savoir que c'est faux.
  const morceaux: string[] = [];
  if (conditionnement && scelles !== null && scelles !== undefined) {
    // « en scellé » est INVARIABLE : « 11 BOITES scellés » n'accordait pas, et
    // le genre d'un nom de contenant saisi par le marchand ne se devine pas.
    morceaux.push(
      `${formatQuantity(scelles)} ${pluralizeUnit(motContenant, scelles)} en scellé`
    );
  }
  if (vrac !== null && vrac !== undefined) {
    morceaux.push(`${formatQuantity(vrac)} ${pluralizeUnit(motDetail, vrac)}`);
  }
  if (morceaux.length === 0) return null;

  return (
    <Text variant="bodySmall" className="mt-2 px-5 text-muted-foreground">
      Disponible : {morceaux.join(" · ")}
    </Text>
  );
}

const TOUCHES = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

function Clavier({
  onChiffre,
  onEffacer,
  onVider,
  court,
}: {
  onChiffre: (c: string) => void;
  onEffacer: () => void;
  onVider: () => void;
  /** Fenêtre courte : les touches passent à la cible minimale (`HAUTEUR_COURTE`). */
  court: boolean;
}) {
  return (
    <View className="mt-3 flex-row flex-wrap px-4">
      {TOUCHES.map((t) => (
        <Touche key={t} onPress={() => onChiffre(t)} label={t} court={court} />
      ))}
      {/* ┌──────────────────────────────────────────────────────────────────┐
          │ LA VIRGULE PREND LA PLACE DU « C », ET LE PAVÉ GARDE 3 COLONNES. │
          │                                                                  │
          │ Douze cases, et il en fallait une treizième. Passer à quatre      │
          │ colonnes est écarté : la largeur d'un tiers est posée en dur       │
          │ juste en dessous, précisément pour que le pavé se lise comme un   │
          │ pavé, et quatre touches par ligne les rendrait trop étroites pour │
          │ la cible tactile de 56 points du comptoir.                       │
          │                                                                  │
          │ Vider reste atteignable par un APPUI LONG sur le retour arrière,  │
          │ et la touche le DIT dans son étiquette d'accessibilité - un geste │
          │ qu'on ne peut pas découvrir est un geste perdu.                   │
          └──────────────────────────────────────────────────────────────────┘ */}
      <Touche onPress={() => onChiffre(SEPARATEUR)} label={SEPARATEUR} court={court} />
      <Touche onPress={() => onChiffre("0")} label="0" court={court} />
      <Touche
        court={court}
        onPress={onEffacer}
        onLongPress={onVider}
        icone="ion:backspace-outline"
        label="Effacer. Appui long pour tout effacer"
        secondaire
      />
    </View>
  );
}

function Touche({
  onPress,
  onLongPress,
  label,
  icone,
  secondaire,
  court,
}: {
  onPress: () => void;
  onLongPress?: () => void;
  label: string;
  icone?: "ion:backspace-outline";
  secondaire?: boolean;
  court: boolean;
}) {
  const { pos, min } = useCibles();
  return (
    // Largeur d'un tiers posée explicitement : un `flex-wrap` libre laisserait
    // quatre touches passer sur une ligne dès que la police grossit, et le pavé
    // ne se lirait plus comme un pavé.
    <View className="w-1/3 p-1">
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        haptic="selection"
        style={{ height: court ? min : pos }}
        className={`items-center justify-center rounded-xl ${
          secondaire ? "bg-muted" : "bg-secondary"
        } active:opacity-70`}
        accessibilityLabel={label}
      >
        {icone ? (
          <Icon name={icone} size={22} />
        ) : (
          <Text variant="h3">{label}</Text>
        )}
      </Pressable>
    </View>
  );
}

/** « 2 casiers + 3 bouteilles », ou « Aucune quantité » tant que rien n'est saisi. */
function resume(
  saisie: Saisie,
  conditionnement: ReturnType<typeof getPackaging>,
  motContenant: string,
  motDetail: string
): string {
  const parts: string[] = [];
  if (conditionnement && saisie.packages > 0) {
    parts.push(
      `${formatQuantity(saisie.packages)} ${pluralizeUnit(motContenant, saisie.packages)}`
    );
  }
  if (saisie.loose > 0) {
    parts.push(`${formatQuantity(saisie.loose)} ${pluralizeUnit(motDetail, saisie.loose)}`);
  }
  return parts.length ? parts.join(" + ") : "Aucune quantité";
}
