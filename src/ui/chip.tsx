/**
 * Puce : filtre de rubrique, filtre actif retirable, choix court.
 *
 * Elle était déjà réimplémentée à la main DEUX fois avant ce lot (les rubriques
 * du comptoir et les moyens de paiement de l'encaissement). La sortir efface
 * deux dettes en naissant.
 *
 * Miroir des `Badge` orange à croix du back-office et de ses puces de filtre.
 */
import { ScrollView, View } from "react-native";

import { debordCompact } from "./cibles";
import { useCibles, useDisposition } from "./disposition";
import { afficheLibelles } from "./disposition-regles";
import { Icon, type IconName } from "./icon";
import { Pastille } from "./pastille";
import { Pressable } from "./pressable";
import { Text } from "./text";

export function Chip({
  label,
  actif = false,
  onPress,
  onRetirer,
  icon,
  pastille,
}: {
  label: string;
  actif?: boolean;
  onPress?: () => void;
  /** Présent : la puce porte une croix de retrait (puce de filtre actif). */
  onRetirer?: () => void;
  icon?: IconName;
  /**
   * La couleur d'une catégorie, telle que le marchand l'a choisie.
   *
   * Le back-office rend un point coloré devant chaque nom de rubrique, dans
   * son sélecteur comme dans son tableau : c'est ce qui permet de retrouver
   * « Carburant » d'un coup d'oeil dans une liste de vingt. Rendue AVANT
   * l'icône, et jamais avec elle - deux marques à gauche du même libellé se
   * disputent la lecture.
   */
  pastille?: string | null;
}) {
  // Une puce est un contrôle COMPACT : 40 points dessinés, 48 touchés par un
  // débord vertical seul. Deux puces voisines d'une rangée ne se partagent
  // donc rien. Voir `ui/cibles.ts`.
  const c = useCibles();
  const debord = debordCompact(c);
  return (
    <Pressable
      onPress={onPress}
      haptic={onPress ? "selection" : "none"}
      disabled={!onPress && !onRetirer}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={label}
      hitSlop={debord}
      // Une puce au libellé d'une lettre (« F ») faisait 37 points de large :
      // le débord ne s'étend jamais sur les côtés, c'est donc la boîte qui
      // porte la largeur minimale d'une cible.
      style={{ height: c.compacte, minWidth: c.min }}
      className={`flex-row items-center justify-center gap-1.5 rounded-full border px-3 ${
        actif ? "border-primary bg-primary" : "border-border bg-card"
      }`}
    >
      {pastille ? (
        <Pastille couleur={pastille} taille={8} />
      ) : icon ? (
        <Icon name={icon} size={14} color={actif ? "primaryForeground" : "mutedForeground"} />
      ) : null}
      <Text
        variant="bodySmall"
        className={actif ? "font-sans-medium text-primary-foreground" : "font-sans-medium text-foreground"}
      >
        {label}
      </Text>
      {onRetirer ? (
        // La croix occupe toute la hauteur de la puce et son bord droit : un
        // carré, pas un glyphe de 14 points agrandi par un débord qui
        // empiéterait sur le libellé.
        <Pressable
          onPress={onRetirer}
          accessibilityRole="button"
          accessibilityLabel={`Retirer le filtre ${label}`}
          className="-mr-3 items-center justify-center rounded-full"
          hitSlop={debord}
          style={{ width: c.compacte, height: c.compacte }}
        >
          <Icon name="X" size={14} color={actif ? "primaryForeground" : "mutedForeground"} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

/**
 * Rangée de puces à défilement horizontal.
 *
 * `flexGrow: 0` et une hauteur EXPLICITE ne sont pas décoratifs : dans une
 * feuille basse à taille dynamique, il n'existe aucune hauteur de parent à
 * hériter, et un `ScrollView` horizontal s'y mesure à zéro. La feuille sortait
 * alors avec son titre et rien d'autre - vérifié sur l'émulateur, sans la
 * moindre erreur en journal. La hauteur est celle d'une CIBLE, pas d'une puce :
 * un `ScrollView` rogne ce qui dépasse de sa boîte, débord tactile compris, et
 * une rangée à la hauteur de la puce aurait coupé la zone touchée à 40 points.
 *
 * ⚠ `flexShrink: 0` pour la raison inverse. Un `ScrollView` se comprime par
 * défaut : posée au-dessus d'une liste longue, comme au comptoir, la rangée
 * cédait une partie de sa hauteur à la liste, et les puces sortaient rognées
 * par le bas (30 points mesurés sur l'émulateur).
 */
export function ChipRow({ children }: { children: React.ReactNode }) {
  const { min } = useCibles();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, flexShrink: 0, height: min }}
      contentContainerStyle={{ alignItems: "center", gap: 8, paddingRight: 16 }}
    >
      {children}
    </ScrollView>
  );
}

/** Bouton « Filtres » avec sa pastille de décompte. */
export function BoutonFiltres({ actifs, onPress }: { actifs: number; onPress: () => void }) {
  const avecTexte = afficheLibelles(useDisposition().largeur);
  const { min } = useCibles();
  return (
    <Pressable
      onPress={onPress}
      haptic="selection"
      accessibilityRole="button"
      accessibilityLabel={
        actifs > 0 ? `Filtres, ${actifs} ${actifs >= 2 ? "actifs" : "actif"}` : "Filtres"
      }
      className={`flex-row items-center justify-center gap-1.5 rounded-lg border px-3 ${
        actifs > 0 ? "border-primary bg-accent" : "border-border bg-card"
      }`}
      style={{ height: min, minWidth: min }}
    >
      <Icon name="Filter" size={18} color={actifs > 0 ? "accentForeground" : "foreground"} />
      {avecTexte ? (
        <Text
          variant="bodySmall"
          numberOfLines={1}
          className={actifs > 0 ? "font-sans-medium text-accent-foreground" : "font-sans-medium"}
        >
          Filtres
        </Text>
      ) : null}
      {actifs > 0 ? (
        // Pastille RONDE À CONTENU VARIABLE : `min-w` et jamais `w`, sinon
        // « 12 » déborde du cercle. `min-h` pour la même raison en hauteur :
        // le chiffre suit l'échelle de texte, et à 15 points sur un terminal
        // il sortait d'un cercle de 18.
        <View className="min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1">
          <Text className="text-xs font-sans-bold text-primary-foreground">{String(actifs)}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}
