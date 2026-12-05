import { ActivityIndicator, View } from "react-native";

import { debordCompact, type Cibles } from "./cibles";
import { fusionner } from "./classes";
import { useCibles, useDisposition } from "./disposition";
import { afficheLibelles } from "./disposition-regles";
import { Icon, type IconName } from "./icon";
import { Pressable, type HapticKind } from "./pressable";
import { Text } from "./text";
import { useTheme } from "./theme";
import type { Palette } from "./tokens";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "destructive";

/**
 * Les hauteurs viennent de `useCibles()` (`ui/cibles.ts`), jamais d'une classe :
 * `sm` est un contrôle compact (40 dessinés, 48 touchés par un débord vertical),
 * `md` la cible minimale (48), `lg` un cran au-dessus, `pos` le comptoir (56).
 * Toutes grandissent avec le texte sur un grand écran.
 */
export type ButtonSize = "sm" | "md" | "lg" | "pos";

const VARIANTS: Record<
  ButtonVariant,
  { box: string; label: string; icon: keyof Palette }
> = {
  primary: {
    box: "bg-primary",
    label: "text-primary-foreground",
    icon: "primaryForeground",
  },
  secondary: {
    box: "bg-secondary",
    label: "text-secondary-foreground",
    icon: "secondaryForeground",
  },
  outline: {
    box: "border border-input bg-transparent",
    label: "text-foreground",
    icon: "foreground",
  },
  ghost: { box: "bg-transparent", label: "text-foreground", icon: "foreground" },
  destructive: {
    box: "bg-destructive",
    label: "text-destructive-foreground",
    icon: "destructiveForeground",
  },
};

const SIZES: Record<ButtonSize, { box: string; text: "bodySmall" | "label" | "body" }> = {
  sm: { box: "px-3", text: "bodySmall" },
  md: { box: "px-4", text: "label" },
  lg: { box: "px-5", text: "body" },
  pos: { box: "px-6", text: "body" },
};

/** La hauteur d'un bouton, et le débord qui complète un bouton compact. */
function geometrie(size: ButtonSize, c: Cibles): {
  minHeight: number;
  hitSlop?: ReturnType<typeof debordCompact>;
} {
  switch (size) {
    case "sm":
      return { minHeight: c.compacte, hitSlop: debordCompact(c) };
    case "md":
      return { minHeight: c.min };
    case "lg":
      return { minHeight: c.min + 4 };
    case "pos":
      return { minHeight: c.pos };
  }
}

export interface ButtonProps {
  children: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Affiche un indicateur ET bloque l'appui : un double envoi crée deux ventes. */
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  leftIcon?: IconName;
  rightIcon?: IconName;
  haptic?: HapticKind;
  className?: string;
}

export function Button({
  children,
  onPress,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  fullWidth = false,
  leftIcon,
  rightIcon,
  haptic = "selection",
  className = "",
}: ButtonProps) {
  const { colors } = useTheme();
  const v = VARIANTS[variant];
  const s = SIZES[size];
  const g = geometrie(size, useCibles());
  const inactive = disabled || loading;

  return (
    <Pressable
      onPress={inactive ? undefined : onPress}
      hitSlop={g.hitSlop}
      style={{ minHeight: g.minHeight }}
      disabled={inactive}
      haptic={inactive ? "none" : haptic}
      accessibilityRole="button"
      // ⚠ L'ÉTIQUETTE EST POSÉE, pas déduite des enfants. Sans elle, Android
      // remplace la description par « busy » pendant le chargement et ne la
      // rétablit pas ensuite : relevé le 2026-11-14 sur le bandeau des
      // notifications, un lecteur d'écran annonçait occupé un bouton au repos.
      accessibilityLabel={typeof children === "string" ? children : undefined}
      accessibilityState={{ disabled: inactive, busy: loading }}
      pressedClassName="active:opacity-80"
      // ⚠ `fusionner`, ET PAS UNE CONCATÉNATION. En NativeWind, deux classes
      // qui touchent la même propriété se départagent par ORDRE ALPHABÉTIQUE
      // dans la feuille compilée, pas par l'ordre du `className` : un appelant
      // qui demande `rounded-full` perdait contre le `rounded-lg` d'ici
      // (« f » < « l »), et son bouton restait carré, sans le moindre
      // avertissement. Même piège que `Text` et `Card`, par un troisième
      // chemin. Voir `ui/classes.ts`.
      className={fusionner(
        `flex-row items-center justify-center rounded-lg ${s.box} ${v.box} ${
          inactive ? "opacity-50" : ""
        } ${fullWidth ? "w-full" : "self-start"}`,
        className
      )}
    >
      {/* ┌──────────────────────────────────────────────────────────────────┐
          │ LA ROUE PREND LA PLACE DE L'ICÔNE, PAS CELLE DU LIBELLÉ.        │
          │                                                                  │
          │ Elle remplaçait tout le contenu. Deux conséquences, mesurées sur │
          │ l'émulateur :                                                    │
          │                                                                  │
          │  - un bouton qui n'est pas pleine largeur se RÉTRÉCIT à la       │
          │    taille de la roue. Dans un bandeau, « Synchroniser » devient  │
          │    une pastille de vingt points qui ne dit plus rien de ce qui   │
          │    se passe ;                                                    │
          │  - le libellé de chargement n'était JAMAIS rendu. Trois écrans   │
          │    en écrivaient pourtant un - « Synchronisation en cours »,     │
          │    « Clôture… », « Enregistrement… » - et personne ne l'a jamais │
          │    lu. Un texte écrit pour être vu et qui ne l'est pas est une   │
          │    information perdue deux fois : à l'écriture et à la lecture.  │
          └──────────────────────────────────────────────────────────────────┘ */}
      {loading ? (
        <View className="mr-2">
          <ActivityIndicator size="small" color={colors[v.icon]} />
        </View>
      ) : leftIcon ? (
        <View className="mr-2">
          <Icon name={leftIcon} size={18} color={v.icon} />
        </View>
      ) : null}
      {/* ┌──────────────────────────────────────────────────────────────────┐
          │ UNE SEULE LIGNE, TOUJOURS.                                      │
          │                                                                  │
          │ Une seconde ligne doublerait la hauteur du bouton et décalerait  │
          │ tout ce qui le suit ; dans une rangée de boutons, ils ne seraient│
          │ plus alignés. Et Android en créait                               │
          │ une sur des libellés qui tiennent : la boîte du texte sort d'un  │
          │ point plus étroite que ce qu'il dessine (arrondi des bords au    │
          │ pixel), et le dernier mot passe à la ligne. Mesuré sur la fiche  │
          │ d'entrepôt, téléphone ET tablette : « Voir les niveaux de » au   │
          │ lieu de « … de stock », avec la place du mot restée vide.        │
          │ `textBreakStrategy="simple"` n'y change rien ; une ligne         │
          │ imposée, si. Un libellé vraiment trop long finit par des points  │
          │ de suspension (`flexShrink`), ce qui se lit, au lieu d'un mot    │
          │ manquant, qui ne se voit pas.                                    │
          └──────────────────────────────────────────────────────────────────┘ */}
      <Text
        variant={s.text}
        className={v.label}
        numberOfLines={1}
        style={{ flexShrink: 1 }}
      >
        {children}
      </Text>
      {rightIcon && !loading ? (
        <View className="ml-2">
          <Icon name={rightIcon} size={18} color={v.icon} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** Bouton réduit à son icône. La cible reste pleine, seul le dessin rétrécit. */
export function IconButton({
  name,
  onPress,
  variant = "ghost",
  label,
  texte,
  disabled = false,
  size = 22,
}: {
  name: IconName;
  onPress?: () => void;
  variant?: ButtonVariant;
  /** Obligatoire : sans lui, la commande est muette pour un lecteur d'écran. */
  label: string;
  /**
   * Le mot écrit à côté de l'icône, là où le volet a la place. Un bouton de
   * rangée (« Retirer », « Appeler ») reste une icône : le répéter sur chaque
   * ligne ferait du bruit.
   */
  texte?: string;
  disabled?: boolean;
  size?: number;
}) {
  const v = VARIANTS[variant];
  const avecTexte = afficheLibelles(useDisposition().largeur) && Boolean(texte);
  const { min } = useCibles();
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={avecTexte ? { height: min } : { width: min, height: min }}
      className={`items-center justify-center rounded-lg ${avecTexte ? "flex-row gap-2 px-3" : ""} ${
        v.box
      } ${disabled ? "opacity-50" : ""}`}
    >
      <Icon name={name} size={avecTexte ? 18 : size} color={v.icon} />
      {avecTexte ? (
        <Text variant="bodySmall" numberOfLines={1} className="font-sans-medium">
          {texte}
        </Text>
      ) : null}
    </Pressable>
  );
}
