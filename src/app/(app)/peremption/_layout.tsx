import { Stack } from "expo-router";

/** Écran hors de la barre d'onglets : on y arrive du hub Stock ou d'une alerte. */
export default function Layout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
