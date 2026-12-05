/**
 * Zone tactile de base.
 *
 * Trois choses que `Pressable` de React Native ne fait pas seul et qu'aucun
 * écran ne devrait avoir à refaire :
 *
 * 1. **Une zone touchée qui est la boîte dessinée, et rien d'autre.** Aucun
 *    `hitSlop` par défaut, et une rétention réduite à la tolérance de
 *    glissement d'Android. C'est la BOÎTE qui est assez grande (48 points au
 *    moins, `ui/cibles.ts`), jamais un débord invisible.
 *
 *    ⚠ LE DÉBORD DE 8 POINTS QUI VIVAIT ICI FAISAIT OUVRIR LA RANGÉE VOISINE.
 *    Deux rangées empilées se partageaient une bande de seize points, et
 *    Android la donne à la rangée du DESSOUS. Reproduit sur le menu du
 *    terminal : un appui dans le bas de « Synchronisation » ouvrait
 *    « Opérations à corriger ». Ne pas le remettre « pour agrandir la
 *    cible » : agrandir la boîte.
 * 2. **Un retour haptique.** Dans un marché bruyant on n'entend pas le
 *    terminal ; la vibration est le seul accusé de réception fiable.
 * 3. **Un état pressé visible**, sans quoi l'utilisateur appuie deux fois.
 */
import * as Haptics from "expo-haptics";
import {
  Pressable as RNPressable,
  type PressableProps as RNPressableProps,
} from "react-native";

import { TOLERANCE_APPUI } from "./cibles";
import { HIT } from "./tokens";

export type HapticKind = "none" | "selection" | "success" | "warning" | "error";

async function vibrate(kind: HapticKind) {
  if (kind === "none") return;
  try {
    if (kind === "selection") return await Haptics.selectionAsync();
    const type =
      kind === "success"
        ? Haptics.NotificationFeedbackType.Success
        : kind === "warning"
          ? Haptics.NotificationFeedbackType.Warning
          : Haptics.NotificationFeedbackType.Error;
    await Haptics.notificationAsync(type);
  } catch {
    // Un terminal sans moteur haptique ne doit jamais faire échouer un appui.
  }
}

export interface PressableProps extends Omit<RNPressableProps, "children" | "className"> {
  className?: string;
  /**
   * Retour visuel pendant l'appui, écrit avec la variante `active:` de
   * NativeWind. Sans lui, l'utilisateur appuie deux fois faute de savoir si
   * son geste a porté, ce qui sur un encaissement crée deux ventes.
   */
  pressedClassName?: string;
  haptic?: HapticKind;
  children?: React.ReactNode;
}

export function Pressable({
  className = "",
  pressedClassName = "active:opacity-70",
  haptic = "selection",
  onPress,
  hitSlop,
  pressRetentionOffset = TOLERANCE_APPUI,
  children,
  ...rest
}: PressableProps) {
  return (
    <RNPressable
      hitSlop={hitSlop}
      // ⚠ La rétention de React Native (20 à 30 points) faisait partir la cible
      // de DÉPART quand le doigt glissait sur la voisine avant de se lever.
      pressRetentionOffset={pressRetentionOffset}
      onPress={(event) => {
        void vibrate(haptic);
        onPress?.(event);
      }}
      className={`${className} ${pressedClassName}`}
      {...rest}
    >
      {children}
    </RNPressable>
  );
}

export { HIT };
