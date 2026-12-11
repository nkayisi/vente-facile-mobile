/**
 * Les lots d'un rayon, sur sa fiche : ce qu'il porte, à quelle date.
 *
 * Lu HORS LIGNE (`data/peremption.ts`). Chaque lot mène à l'écran
 * Péremptions, où se font les gestes (retrait, correction, datation) : la
 * fiche montre, elle n'agit pas.
 *
 * La carte disparaît quand il n'y a rien à montrer : ni lot, ni marchandise
 * périssable sans date.
 */
import { useCallback } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { dateFrDuJour, formatQuantity, joursRestants } from "@vente-facile/core";

import { jourISO } from "@/data/dates";
import { useLecture } from "@/data/live";
import { listeLots, partsSansDate, type LotLocal } from "@/data/peremption";
import { etiquetteDuLot } from "@/data/peremption-regles";
import { Card, CardHeader, Divider, ListItem } from "@/ui";

/** Seul le périmé se signale en couleur ; la proximité se lit au sous-titre. */
const TON = {
  perime: "destructive",
  bientot: "default",
  ok: "default",
  sans_date: "muted",
} as const;

const TABLES = ["stock_batches", "stocks", "products", "units", "organization_settings"];

/** Au-delà, l'écran Péremptions les montre tous. */
const LOTS_AFFICHES = 12;

function sousTitre(lot: LotLocal, aujourdhui: string): string {
  if (!lot.peremption) return "Sans date";
  return `${dateFrDuJour(lot.peremption)} · ${etiquetteDuLot(joursRestants(lot.peremption, aujourdhui))}`;
}

export function SectionLots({
  produitId,
  entrepotId,
  perissable,
}: {
  produitId: string;
  entrepotId: string | null;
  perissable: boolean;
}) {
  const charger = useCallback(async () => {
    if (!entrepotId) return null;
    const [lots, parts] = await Promise.all([
      listeLots({ produitId, entrepot: entrepotId, onglet: "tous", limite: LOTS_AFFICHES }),
      perissable ? partsSansDate({ produitId, entrepot: entrepotId }) : Promise.resolve([]),
    ]);
    // Une part par variante : une seule se lit avec son unité, plusieurs se
    // somment.
    const affichee =
      parts.length === 0
        ? null
        : parts.length === 1
          ? parts[0].sansDateAffichee
          : formatQuantity(parts.reduce((s, p) => s + p.sansDate, 0));
    return { lots, affichee };
  }, [produitId, entrepotId, perissable]);
  const { donnees } = useLecture(charger, { tables: TABLES, deps: [produitId, entrepotId, perissable] });

  if (!donnees || (donnees.lots.total === 0 && !donnees.affichee)) return null;
  const aujourdhui = jourISO(new Date());
  const restants = donnees.lots.total - donnees.lots.elements.length;

  return (
    <Card className="p-0">
      <View className="p-4 pb-0">
        <CardHeader title="Lots" />
      </View>
      {donnees.lots.elements.map((lot, i) => (
        <View key={lot.id}>
          {i > 0 ? <Divider /> : null}
          <ListItem
            title={lot.numero}
            subtitle={sousTitre(lot, aujourdhui)}
            value={lot.quantiteAffichee}
            valueTone={TON[lot.etat]}
            icon={lot.etat === "perime" ? "AlertTriangle" : "CalendarCheck"}
            chevron
            onPress={() => router.push(`/peremption?lot=${lot.id}`)}
          />
        </View>
      ))}
      {restants > 0 ? (
        <>
          <Divider />
          <ListItem
            title={`${restants} ${restants < 2 ? "autre lot" : "autres lots"}`}
            icon="MoreHorizontal"
            chevron
            onPress={() => router.push("/peremption")}
          />
        </>
      ) : null}
      {donnees.affichee ? (
        <>
          {donnees.lots.elements.length > 0 ? <Divider /> : null}
          <ListItem
            title="Sans date"
            value={donnees.affichee}
            valueTone="muted"
            icon="Calendar"
            chevron
            onPress={() => router.push("/peremption")}
          />
        </>
      ) : null}
    </Card>
  );
}
