/**
 * Le contenu du tiroir : la barre latérale du back-office, à l'identique.
 *
 * Quatre blocs, dans l'ordre exact du web : l'en-tête de marque (logo,
 * « Vente » puis « Facile » en orange, et la croix de fermeture),
 * l'établissement, les sections, et l'avatar du compte en pied.
 *
 * **L'entrée active est en plein orange avec un chevron**, comme sur le web.
 * Elle se lit par `sectionDeLaRoute` (`menu.ts`), qui range aussi les fiches :
 * sur une tablette la barre reste à l'écran pendant qu'on lit une vente, et
 * « Ventes » doit rester allumé sous `/vente/…`.
 *
 * **Deux formes, un seul contenu.** Sur un téléphone, ce menu est le tiroir
 * du hamburger. Sur un grand écran, il est la barre latérale FIXE
 * (`permanent`) : la croix devient le bouton qui la replie en rail, et le
 * comptoir y paraît en tête, puisque la barre d'onglets - où il vit sur un
 * téléphone - n'est plus rendue.
 *
 * **Seules les sections que le rôle peut ouvrir sont listées**, comme sur le
 * web. Elles étaient grisées, avec une pastille « Réservé au gérant » : un
 * caissier lisait six entrées sur onze qu'il ne pouvait pas ouvrir. Voir
 * `entreesDuMenu`.
 */
import { ScrollView, View } from "react-native";
import { usePathname } from "expo-router";
import { ROLE_LABELS } from "@vente-facile/core";

import { useLecture } from "@/data/live";
import { etablissement } from "@/data/organisation";
import { useDeconnexion } from "@/session/deconnexion";
import { pastilleOperations } from "@/features/sync/journal-lisible";
import { useSession } from "@/session/provider";
import { countByState } from "@/sync";
import {
  Avatar,
  Badge,
  Divider,
  Icon,
  Logo,
  Pressable,
  Text,
  useCibles,
  useDisposition,
  useFacteurTexte,
  useMargesSysteme,
  useRepliNavigation,
} from "@/ui";
import { largeurDeLaLaterale } from "@/ui/disposition-regles";
import { allerA } from "./aller";
import { fermerPuis } from "./fermeture";
import { ICONE_INDICATEUR, ICONE_NAVIGATION } from "./metriques";
import {
  CLE_OPERATIONS,
  ENTREES_APPAREIL,
  ENTREE_MA_JOURNEE,
  SECTION_COMPTOIR,
  entreesDuMenu,
  sectionDeLaRoute,
  type EntreeAnnexe,
} from "./menu";
import { PERMISSION_DU_COMPTOIR } from "./onglets";

export function MenuLateral({
  onFermer,
  permanent = false,
}: {
  onFermer: () => void;
  /** La barre latérale fixe d'un grand écran, et non le tiroir. */
  permanent?: boolean;
}) {
  const marges = useMargesSysteme();
  const c = useCibles();
  const facteur = useFacteurTexte();
  // ⚠ DEUX CONTENANTS NE SUIVAIENT PAS L'ÉCHELLE : la pastille de
  // l'établissement et l'avatar du pied étaient écrits en points fixes (40 et
  // 36), si bien qu'ils rapetissaient à vue d'œil à côté d'un texte agrandi de
  // 25 % sur le terminal. Un contenant dont le contenu grandit doit grandir.
  const pastilleEtablissement = Math.round(40 * facteur);
  const avatarDuPied = Math.round(36 * facteur);
  const chemin = usePathname();
  const { snapshot, can } = useSession();
  const { demander } = useDeconnexion();
  const { basculer } = useRepliNavigation();
  const { fenetre } = useDisposition();
  // ┌────────────────────────────────────────────────────────────────────────┐
  // │ LE SEUIL SE COMPARE À L'ÉCHELLE, SINON LE NOM DU COMPTE EST TRONQUÉ.  │
  // │                                                                        │
  // │ 300 points suffisent pour poser le nom et « Quitter » côte à côte - à  │
  // │ l'échelle d'un téléphone. Sur le terminal, le texte, l'avatar et les   │
  // │ cibles grandissent de 25 % quand la barre reste BORNÉE à 320 : le      │
  // │ bouton en toutes lettres y prend 112 points des 288 disponibles, et le │
  // │ pied sortait « Nelson ... » et « Administr... » (vu à l'écran, rk3568  │
  // │ simulé). Un nom tronqué sur la seule ligne qui dit qui est connecté.   │
  // │                                                                        │
  // │ Le bouton retombe donc sur son icône seule, qui garde son étiquette    │
  // │ d'accessibilité : le lecteur d'écran dit toujours « Se déconnecter ».  │
  // └────────────────────────────────────────────────────────────────────────┘
  const quitterEnToutesLettres =
    permanent && largeurDeLaLaterale(fenetre.largeur) >= Math.round(300 * facteur);
  const { donnees: etab } = useLecture(etablissement, { tables: ["organizations"] });
  // Le journal se relit dès qu'il change : une opération refusée pendant que le
  // tiroir est ouvert fait paraître sa pastille sans rouvrir le menu.
  const { donnees: journal } = useLecture(countByState, { tables: ["outbox_operations"] });
  const pastille = journal ? pastilleOperations(journal) : null;

  const entrees = entreesDuMenu(can);
  const active = sectionDeLaRoute(chemin);
  const role = snapshot?.membership?.role ?? null;

  /**
   * Ferme le tiroir, puis va quelque part : une section se REJOINT, une
   * destination de pile se pousse. Voir `fermeture.ts` et `aller.ts`.
   */
  const aller = (href: string) => fermerPuis(onFermer, () => allerA(href, chemin));

  return (
    <View className="flex-1 bg-card" style={{ paddingTop: marges.haut }}>
      {/* 1. Marque, exactement comme le web : « Vente » puis « Facile » orange. */}
      {/* `pl-3` : le tourbillon du dessin touche le bord de son fichier ; collé
          au bord de l'écran, il se lisait comme un logo rogné. Toléré dans un
          tiroir qu'on ouvre une seconde, il ne l'est plus sur une barre fixe. */}
      <View className="flex-row items-center justify-between border-b border-border pl-3 pr-2">
        <View className="flex-row items-center">
          {/* ⚠ L'encre GRANDIT à hauteur de rangée égale, et c'est le
              correctif : `logo.png` est un carré dont plus de la moitié est
              du vide transparent, si bien qu'une boîte de 68 points n'en
              rendait que 51. `Logo` lit l'encre seule. */}
          <Logo hauteur={68} nomAilleurs className="mr-1" />
          {/* ⚠ UN SEUL CORPS, UNE SEULE FAMILLE : SEULE LA COULEUR CHANGE.
              « Vente » sortait en semibold de 18 et « Facile » en REGULAR de
              20 - l'enfant ne portait aucune variante, donc ni la famille du
              parent (un `Text` imbriqué pose son propre style) ni sa taille.
              Le logotype du back-office est d'un bloc (`text-xl font-bold`),
              « Facile » n'y portant que l'orange. */}
          <Text variant="h3">
            Vente
            <Text variant="h3" className="text-primary">
              Facile
            </Text>
          </Text>
        </View>
        {permanent ? (
          // La barre fixe ne se FERME pas, elle se replie en rail ; le choix
          // est retenu d'une session à l'autre (`navigation.repliee`).
          <Pressable
            onPress={fermerPuis(onFermer, basculer)}
            accessibilityRole="button"
            accessibilityLabel="Replier le menu"
            className="items-center justify-center rounded-lg"
            style={{ width: c.min, height: c.min }}
          >
            <Icon name="PanelLeftClose" size={ICONE_NAVIGATION} color="mutedForeground" />
          </Pressable>
        ) : (
          <Pressable
            onPress={fermerPuis(onFermer)}
            accessibilityRole="button"
            accessibilityLabel="Fermer le menu"
            className="items-center justify-center rounded-lg"
            style={{ width: c.min, height: c.min }}
          >
            <Icon name="X" size={ICONE_NAVIGATION} color="mutedForeground" />
          </Pressable>
        )}
      </View>

      {/* 2. Établissement. */}
      <View className="flex-row items-center gap-3 border-b border-border px-4 py-4">
        <View
          className="items-center justify-center rounded-lg bg-accent"
          style={{ width: pastilleEtablissement, height: pastilleEtablissement }}
        >
          <Icon name="Store" size={ICONE_NAVIGATION} color="accentForeground" />
        </View>
        <View className="min-w-0 flex-1">
          <Text variant="body" numberOfLines={1} className="font-sans-medium">
            {snapshot?.organization.name ?? "Établissement"}
          </Text>
          <Text variant="bodySmall" numberOfLines={1} className="text-muted-foreground">
            {etab?.typeAffiche ?? " "}
          </Text>
        </View>
      </View>

      {/* 3. Les sections que le rôle peut ouvrir. */}
      <ScrollView className="flex-1" contentContainerStyle={{ paddingVertical: 12 }}>
        {/*
          Le comptoir, en tête de la barre FIXE seulement. Sur un téléphone il
          vit au centre de la barre d'onglets ; un grand écran ne rend pas
          cette barre, et sans cette entrée on n'atteindrait la vente qu'en
          passant par le hub Ventes. C'est un BOUTON, et non une ligne du
          menu : `MENU` est le miroir exact du back-office, et le geste le
          plus fréquent de la journée mérite d'être distingué d'une section.

          ⚠ JAMAIS EN PLEIN ORANGE : c'est la marque de l'entrée ACTIVE. Rempli,
          il se lisait comme une deuxième page ouverte. Le contour dit « une
          action », le plein dit « vous êtes ici ».
        */}
        {permanent && can(PERMISSION_DU_COMPTOIR) ? (
          <View className="px-3 pb-2">
            <Pressable
              onPress={aller("/vendre")}
              haptic="selection"
              accessibilityRole="link"
              accessibilityState={{ selected: active === SECTION_COMPTOIR }}
              accessibilityLabel="Point de vente"
              className="flex-row items-center justify-center gap-2 rounded-lg border border-primary bg-accent px-4 active:bg-primary/15"
              style={{ minHeight: c.min }}
            >
              <Icon name="ShoppingCart" size={ICONE_NAVIGATION} color="primary" />
              {/* Le geste le plus fréquent de la journée : il ne s'écrit pas
                  plus petit qu'une section du menu. */}
              <Text variant="body" className="font-sans-semibold text-primary">
                Vendre
              </Text>
            </Pressable>
          </View>
        ) : null}
        {entrees.map((e) => {
          const estActive = e.cle === active;
          return (
            // ┌──────────────────────────────────────────────────────────────┐
            // │ UNE CIBLE ENTIÈRE, ET RIEN AU-DELÀ.                         │
            // │                                                              │
            // │ La rangée faisait 42,5 points sur le terminal, et `Pressable`│
            // │ l'étendait de 8 de chaque côté : la voisine du dessous       │
            // │ prenait la bande commune. Elle fait maintenant la hauteur    │
            // │ d'une cible (`useCibles`, 60 sur le terminal) et la zone     │
            // │ touchée s'arrête à son bord.                                 │
            // └──────────────────────────────────────────────────────────────┘
            <View key={e.cle} className="px-3 py-0.5">
              <Pressable
                onPress={aller(e.href)}
                haptic="selection"
                accessibilityRole="link"
                accessibilityState={{ selected: estActive }}
                accessibilityLabel={e.label}
                style={{ minHeight: c.min }}
                className={`flex-row items-center gap-3 rounded-lg px-4 py-2${
                  estActive ? " bg-primary" : ""
                }`}
              >
                <Icon
                  name={e.icon}
                  size={ICONE_NAVIGATION}
                  color={estActive ? "primaryForeground" : "foreground"}
                />
                {/* DEUX lignes, jamais une coupure : sous une grande police
                    système, « Rapports & statistiques » sortait « Rapports &
                    statisti… », et une entrée de menu tronquée ne se lit plus.
                    C'est le CORPS DE TEXTE, et non le corps secondaire : ces
                    onze sections sont le squelette de l'application, et un
                    terminal posé sur un comptoir se lit à bout de bras. */}
                <Text
                  variant="body"
                  numberOfLines={2}
                  className={
                    estActive
                      ? "flex-1 font-sans-medium text-primary-foreground"
                      : "flex-1 font-sans-medium text-foreground"
                  }
                >
                  {e.label}
                </Text>
                {estActive ? (
                  <Icon name="ChevronRight" size={ICONE_INDICATEUR} color="primaryForeground" />
                ) : null}
              </Pressable>
            </View>
          );
        })}

        <Divider />

        {/*
          ┌──────────────────────────────────────────────────────────────────┐
          │ « MA JOURNÉE » NE PEUT PAS VIVRE DANS `MENU`.                   │
          │                                                                  │
          │ `MENU` est recopié ligne à ligne de la barre latérale du web, et  │
          │ `menu.test.ts` compare les libellés, les glyphes, les permissions │
          │ ET la longueur : y ajouter une entrée propre au mobile ferait     │
          │ échouer trois assertions, à juste titre - c'est ce test qui       │
          │ empêche les deux surfaces de dériver.                             │
          │                                                                  │
          │ Elle est donc dans son propre bloc, et le registre est différent  │
          │ de celui du menu : les entrées ci-dessus sont les SECTIONS        │
          │ de l'établissement, celle-ci est MA lecture.                      │
          │                                                                  │
          │ Elle est ouverte à tous les rôles, et c'est tout son objet : les  │
          │ huit onglets de « Rapports & statistiques » sont gardés par       │
          │ `reports.view`, accordé au seul propriétaire et au gérant. Un     │
          │ caissier n'avait donc aucune lecture de sa propre journée, ce qui  │
          │ est la contrepartie du cloisonnement.                             │
          └──────────────────────────────────────────────────────────────────┘
        */}
        <View className="px-3 pt-2">
          {/* Un en-tête de groupe à douze points sous des entrées à seize
              disparaissait. `label` le rend lisible, la couleur sourde le
              garde subordonné : il ne rivalise pas avec ce qu'il coiffe. */}
          <Text variant="label" className="px-4 pb-1 uppercase text-muted-foreground">
            Moi
          </Text>
          <LigneAnnexe
            entree={ENTREE_MA_JOURNEE}
            active={active === ENTREE_MA_JOURNEE.cle}
            description="Ma journée : mes ventes, mes encaissements, mes dépenses"
            accentuee
            aller={aller}
          />
        </View>

        <Divider />

        {/* Bloc propre au terminal : sans miroir dans le back-office. */}
        <View className="px-3 pt-2">
          <Text variant="label" className="px-4 pb-1 uppercase text-muted-foreground">
            Cet appareil
          </Text>
          {ENTREES_APPAREIL.map((a) => {
            const badge = a.cle === CLE_OPERATIONS ? pastille : null;
            return (
              <LigneAnnexe
                key={a.cle}
                entree={a}
                active={active === a.cle}
                description={badge ? badge.etiquette : a.label}
                badge={badge}
                aller={aller}
              />
            );
          })}
        </View>
      </ScrollView>

      {/* 4. Compte, en pied comme l'avatar du web. */}
      <View
        className="flex-row items-center gap-3 border-t border-border px-4 py-3"
        style={{ paddingBottom: marges.bas + 12 }}
      >
        <Pressable
          onPress={aller("/profil")}
          accessibilityRole="link"
          accessibilityLabel="Mon profil"
          className="items-center justify-center"
          style={{ width: c.min, height: c.min }}
        >
          <Avatar nom={snapshot?.user.full_name} taille={avatarDuPied} />
        </Pressable>
        <View className="min-w-0 flex-1">
          <Text variant="body" numberOfLines={1} className="font-sans-medium">
            {snapshot?.user.full_name ?? ""}
          </Text>
          <Text variant="bodySmall" numberOfLines={1} className="text-muted-foreground">
            {role ? ROLE_LABELS[role] : ""}
          </Text>
        </View>
        <Pressable
          onPress={fermerPuis(onFermer, demander)}
          accessibilityRole="button"
          accessibilityLabel="Se déconnecter"
          className="flex-row items-center justify-center gap-1.5 rounded-lg"
          style={
            quitterEnToutesLettres
              ? { height: c.min, paddingHorizontal: 8 }
              : { width: c.min, height: c.min }
          }
        >
          <Icon name="LogOut" size={ICONE_NAVIGATION} color="destructive" />
          {quitterEnToutesLettres ? (
            <Text variant="label" className="text-destructive">
              Quitter
            </Text>
          ) : null}
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Une ligne de « Moi » ou de « Cet appareil ». Comme une section, elle s'allume
 * en plein orange sur son écran : sans cela, la barre restée à l'écran ne disait
 * plus où l'on était.
 */
function LigneAnnexe({
  entree,
  active,
  description,
  accentuee = false,
  badge,
  aller,
}: {
  entree: EntreeAnnexe;
  active: boolean;
  description: string;
  /** « Ma journée » a le poids d'une section, « Cet appareil » reste en retrait. */
  accentuee?: boolean;
  badge?: ReturnType<typeof pastilleOperations>;
  /** La fabrique du menu : elle referme le tiroir AVANT d'aller quelque part. */
  aller: (href: string) => () => void;
}) {
  const { min } = useCibles();
  const couleur = active ? "primaryForeground" : accentuee ? "foreground" : "mutedForeground";
  const texte = active
    ? "flex-1 font-sans-medium text-primary-foreground"
    : accentuee
      ? "flex-1 font-sans-medium text-foreground"
      : "flex-1 text-muted-foreground";
  return (
    <Pressable
      onPress={aller(entree.href)}
      haptic="selection"
      accessibilityRole="link"
      accessibilityState={{ selected: active }}
      accessibilityLabel={description}
      // Les lignes « Cet appareil » étaient COLLÉES et chacune débordait de 8
      // points : le bas de « Synchronisation » ouvrait « Opérations à
      // corriger » (reproduit sur l'émulateur, géométrie du terminal).
      style={{ minHeight: min }}
      className={`my-0.5 flex-row items-center gap-3 rounded-lg px-4 py-2${active ? " bg-primary" : ""}`}
    >
      {/* ⚠ LA MÊME TAILLE QUE LES SECTIONS, et le retrait par la couleur
          seule : ces lignes sont alignées sous la même colonne de glyphes, et
          un glyphe plus petit y paraîtrait mal rendu plutôt que secondaire. */}
      <Icon name={entree.icon} size={ICONE_NAVIGATION} color={couleur} />
      <Text variant="body" numberOfLines={2} className={texte}>
        {entree.label}
      </Text>
      {badge ? <Badge tone={badge.ton}>{badge.texte}</Badge> : null}
      {active ? <Icon name="ChevronRight" size={ICONE_INDICATEUR} color="primaryForeground" /> : null}
    </Pressable>
  );
}
