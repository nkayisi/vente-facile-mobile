/**
 *
 * Le corps lit son identifiant par `useIdDeFiche()` et en sort par
 * `useSortieDeFiche()` (voir `ui/liste-fiche.tsx`), comme toute fiche.
 * Fiche d'un entrepôt. Miroir de `stock/warehouses/[id]/page.tsx`.
 *
 * **« Unités au total » additionne des unités de PRODUITS DIFFÉRENTS**, donc
 * des choses qui ne s'additionnent pas vraiment. Le libellé le dit, faute de
 * quoi le nombre se lit comme un nombre de contenants : c'est la correction que
 * le back-office a dû appliquer à cette même carte.
 */
import { useCallback } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { formatPrice, formatQuantity } from "@vente-facile/core";

import { useLecture } from "@/data/live";
import { detailEntrepot } from "@/data/stock";
import { useAssortimentTire } from "@/data/assortiment";
import {
  Flux,
  AppBar, Badge, Button, Card, CardHeader, EmptyState, Screen, Spinner,
  StatStrip, StatStripItem, StatValue, Text,
  useIdDeFiche,
  useSortieDeFiche,
} from "@/ui";

const TABLES = ["warehouses", "stocks", "products", "product_availabilities"];

export function FicheEntrepot() {
  const id = useIdDeFiche();
  const sortir = useSortieDeFiche();
  const charger = useCallback(() => detailEntrepot(id), [id]);
  const tire = useAssortimentTire();
  const { donnees: e, chargement } = useLecture(charger, { tables: TABLES, deps: [id, tire] });

  if (chargement && !e) {
    return (
      <Screen>
        <AppBar title="Entrepôt" />
        <View className="flex-1 items-center justify-center">
          <Spinner />
        </View>
      </Screen>
    );
  }

  if (!e) {
    return (
      <Screen padded={false}>
        <AppBar title="Entrepôt" />
        <EmptyState
          icon="Warehouse"
          title="Entrepôt introuvable"
          message="Il n'est pas encore descendu sur ce terminal, ou il a été supprimé."
          action={{ label: "Retour", onPress: sortir }}
        />
      </Screen>
    );
  }

  return (
    <Screen scroll padded={false}>
      <AppBar
        title={e.nom}
        subtitle={e.code}
        right={
          e.parDefaut ? (
            <Badge tone="primary">Principal</Badge>
          ) : !e.actif ? (
            <Badge tone="neutral">Inactif</Badge>
          ) : undefined
        }
      />

      <View className="gap-4 p-4">
        <Flux className="gap-4">
          <Card>
            <Text variant="caption" className="mb-1">
              Valeur du stock
            </Text>
            <StatValue value={formatPrice(e.valeurStock)} />
          </Card>

          <StatStrip>
            <StatStripItem label="Produits" value={String(e.produits)} icon="Package" />
            <StatStripItem
              label="Unités au total"
              value={formatQuantity(e.unitesAuTotal)}
              icon="Boxes"
            />
            <StatStripItem
              label="Stock bas"
              value={String(e.stockBas)}
              icon="AlertTriangle"
              tone={e.stockBas > 0 ? "warn" : undefined}
            />
            <StatStripItem
              label="En rupture"
              value={String(e.enRupture)}
              icon="PackageX"
              tone={e.enRupture > 0 ? "alert" : undefined}
            />
          </StatStrip>
          <Text variant="caption">
            « Unités au total » additionne des unités de produits différents : elle
            mesure un volume, pas un nombre de contenants.
          </Text>

          {e.disponibles !== null ? (
            <Card>
              <CardHeader
                title="Articles disponibles"
                right={
                  <Text variant="caption" numeric>
                    {formatQuantity(e.disponibles)}
                  </Text>
                }
              />
              <Button
                variant="outline"
                fullWidth
                leftIcon="Package"
                onPress={() => router.push({ pathname: "/entrepot/articles", params: { id } })}
              >
                Voir les articles
              </Button>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Réglages" />
            <View className="gap-1">
              {e.adresse ? <Text variant="bodySmall">{e.adresse}</Text> : null}
              {/* Le stock négatif n'existe plus : la phrase qui le réglait par
                  entrepôt cède la place à ce qui, elle, varie - l'état. Un
                  entrepôt désactivé reste lisible et fermé à toute opération. */}
              <Text variant="caption">
                {e.actif
                  ? "Le stock ne peut pas descendre sous zéro."
                  : "Entrepôt désactivé : son historique se consulte, aucune opération n'y est possible."}
              </Text>
            </View>
          </Card>

          <Button
            variant="outline"
            fullWidth
            leftIcon="Boxes"
            onPress={() => router.push("/rayon")}
          >
            Voir les niveaux de stock
          </Button>
        </Flux>
      </View>
    </Screen>
  );
}
