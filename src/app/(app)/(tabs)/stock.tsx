/**
 * Gestion de stock. Miroir de `app/dashboard/stock/page.tsx`.
 *
 * C'est la page la plus aboutie du back-office en langage visuel, et elle est
 * reprise telle quelle : bandeau de relevés à deux colonnes, section
 * « Opérations » à quatre raccourcis, puis les entrepôts.
 *
 * **Les relevés sont réels**, lus dans les tables tirées : l'écran est juste
 * hors ligne. Depuis le lot 7, les actions d'écriture y sont branchées.
 *
 * Les quatre raccourcis sont DEUX PAR RANGÉE, pastille alignée sur le titre. Le
 * web les écrit en `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`, donc une seule
 * colonne à 390 points ; on s'en écarte sciemment, une cellule de tuile étant
 * ici deux fois moins haute qu'une ligne du back-office. Ce qui est repris mot
 * pour mot, c'est le TITRE de la section et les quatre libellés.
 */
import { View } from "react-native";
import { router } from "expo-router";
import { formatPrice, formatQuantity } from "@vente-facile/core";

import { useLecture } from "@/data/live";
import { entrepots, relevesStock } from "@/data/stock";
import {
  BROUILLON_MOUVEMENT,
  FeuilleNouveauMouvement,
  type BrouillonMouvement,
} from "@/features/stock/feuille-mouvement";
import { useFeuilleAvecBrouillon } from "@/features/brouillons/use-feuille-avec-brouillon";
import { useSession } from "@/session/provider";
import {
  Flux,
  ActionTile,
  Badge,
  Button,
  Card,
  EmptyState,
  Grille,
  Icon,
  LARGEUR_MIN_TUILE,
  PageHeader,
  Pressable,
  Screen,
  SearchInput,
  StatStrip,
  StatStripItem,
  Text,
} from "@/ui";
import { useCallback, useState } from "react";
import { usePerimetreParDefaut } from "@/features/perimetre/use-perimetre";

const TABLES = ["stocks", "products", "warehouses"];

export default function Stock() {
  const { can } = useSession();
  const [recherche, setRecherche] = useState("");
  // La feuille se rouvre sur son brouillon au retour d'une création d'article.
  const feuilleMouvement = useFeuilleAvecBrouillon<BrouillonMouvement>(BROUILLON_MOUVEMENT);
  // Le DÉFAUT du membre : ses entrepôts, même sous « Consulter tous ».
  const perimetre = usePerimetreParDefaut(false);
  const lireReleves = useCallback(() => relevesStock(perimetre), [perimetre]);
  const lireEntrepots = useCallback(() => entrepots(perimetre), [perimetre]);
  const { donnees: r } = useLecture(lireReleves, { tables: TABLES, deps: [perimetre] });
  const { donnees: liste } = useLecture(lireEntrepots, { tables: TABLES, deps: [perimetre] });

  const filtres = (liste ?? []).filter((w) =>
    `${w.nom} ${w.code}`.toLowerCase().includes(recherche.trim().toLowerCase())
  );

  return (
    <Screen scroll edges={[]}>
      <PageHeader
        title="Gestion de stock"
        subtitle="Vue d'ensemble de vos entrepôts, niveaux de stock et mouvements"
        actions={
          // « Nouvel entrepôt » n'est PAS ici : une action se pose à côté de ce
          // sur quoi elle agit. Elle vit dans la section « Entrepôts ».
          can("stock_movements.create") ? (
            <Button
              variant="outline"
              size="sm"
              leftIcon="Activity"
              onPress={feuilleMouvement.ouvrir}
            >
              Entrée de stock
            </Button>
          ) : undefined
        }
      />
      {/* Les six relevés, dans l'ordre EXACT du back-office. */}
      <View className="mt-5">
        <StatStrip>
          <StatStripItem label="Entrepôts" value={String(r?.entrepots ?? 0)} icon="Warehouse" />
          <StatStripItem
            label="Produits en stock"
            value={String(r?.produitsEnStock ?? 0)}
            icon="Package"
          />
          <StatStripItem
            label="Unités au total"
            value={formatQuantity(r?.unitesAuTotal ?? 0)}
            icon="Boxes"
          />
          <StatStripItem
            label="Stock bas"
            value={String(r?.stockBas ?? 0)}
            icon="TrendingDown"
            tone="warn"
          />
          <StatStripItem
            label="En rupture"
            value={String(r?.enRupture ?? 0)}
            icon="PackageX"
            tone="alert"
          />
          <StatStripItem
            label="Valeur totale"
            value={formatPrice(r?.valeurTotale ?? 0)}
            icon="BarChart3"
            tone="accent"
          />
        </StatStrip>
      </View>

      {/* Section « Opérations », titre et libellés repris mot pour mot. */}
      <View className="mt-6">
        <Text variant="h4" className="mb-3">
          Opérations
        </Text>
        {/* Deux par rangée sur un téléphone, les cinq sur une rangée dès que
            la largeur le permet. */}
        <Grille largeurMin={LARGEUR_MIN_TUILE} min={2} max={6}>
          <ActionTile
            forme="grille"
            href="/rayon"
            title="Niveaux de stock"
            description="Ce qui reste en rayon"
            icon="Package"
            accent="primary"
          />
          <ActionTile
            forme="grille"
            href="/mouvement"
            title="Mouvements"
            description="Entrées et sorties"
            icon="ClipboardList"
            accent="chart2"
          />
          <ActionTile
            forme="grille"
            href="/transfert"
            title="Transferts"
            description="D'un entrepôt à l'autre"
            icon="ArrowLeftRight"
            accent="chart3"
          />
          <ActionTile
            forme="grille"
            href="/ajustement"
            title="Ajustements"
            description="Corriger un écart"
            icon="SlidersHorizontal"
            accent="primary"
          />
          {/* ⚠ Une RÉQUISITION n'achète rien et ne bouge aucun stock : elle dit
              « il nous manque ceci ». Elle est ici parce que c'est devant le
              rayon qu'on la constate, pas dans un écran d'achats. */}
          <ActionTile
            forme="grille"
            href="/requisition"
            title="Réquisitions"
            description="Ce qu'il faut acheter"
            icon="ShoppingBasket"
            accent="chart2"
          />
          <ActionTile
            forme="grille"
            href="/peremption"
            title="Péremptions"
            description="Lots périmés et à surveiller"
            icon="CalendarCheck"
            accent="chart3"
          />
        </Grille>
      </View>

      <View className="mt-6">
        <Text variant="h4" className="mb-3">
          Entrepôts
        </Text>
        {/* La CRÉATION d'un entrepôt n'a pas d'acte de synchronisation : elle se
            fait au back-office, réservée au propriétaire. L'écran le dit à qui
            peut la faire, sans bouton grisé. */}
        {can("warehouses.create") ? (
          <Text variant="caption" className="mb-3">
            Pour créer un entrepôt, passez par le back-office.
          </Text>
        ) : null}
        <View className="mb-3">
          <SearchInput valeur={recherche} onChange={setRecherche} placeholder="Rechercher..." />
        </View>

        {filtres.length === 0 ? (
          <EmptyState
            icon="Warehouse"
            title="Aucun entrepôt"
            message={
              recherche
                ? "Essayez un autre nom ou un autre code."
                : "Créez votre premier entrepôt pour commencer à gérer votre stock."
            }
          />
        ) : (
          <Flux className="gap-4">
            {filtres.map((w) => (
              <Pressable
                key={w.id}
                onPress={() => router.push(`/entrepot/${w.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`Entrepôt ${w.nom}`}
                className="rounded-xl bg-card p-4"
              >
                <View className="flex-row items-start gap-3">
                  <View className="h-9 w-9 items-center justify-center rounded-lg bg-chart-2/10">
                    <Icon name="Warehouse" size={18} color="chart2" />
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text variant="label" numberOfLines={1}>
                      {w.nom}
                    </Text>
                    <Text variant="caption" numberOfLines={1}>
                      {w.code}
                    </Text>
                  </View>
                </View>

                {w.adresse ? (
                  <View className="mt-3 flex-row items-center gap-1.5">
                    <Icon name="MapPin" size={14} color="mutedForeground" />
                    <Text variant="caption" numberOfLines={1} className="flex-1">
                      {w.adresse}
                    </Text>
                  </View>
                ) : null}

                <View className="mt-3 flex-row items-center gap-2">
                  {w.parDefaut ? <Badge tone="neutral">Par défaut</Badge> : null}
                  <Badge tone={w.actif ? "success" : "neutral"}>
                    {w.actif ? "Actif" : "Inactif"}
                  </Badge>
                </View>

                <View className="mt-3 flex-row items-center justify-between border-t border-border pt-3">
                  <Text variant="muted">Valeur du stock</Text>
                  <Text variant="bodySmall" numeric className="font-sans-semibold">
                    {formatPrice(w.valeurStock)}
                  </Text>
                </View>
              </Pressable>
            ))}
          </Flux>
        )}
      </View>

      {/* Le raccourci « Entrée de stock » ouvre une FEUILLE par-dessus le
          concentrateur, plutôt que de pousser un écran : c'est un raccourci,
          et on revient forcément ici. Rendue conditionnellement, donc vierge à
          chaque ouverture - voir la docstring de la feuille. */}
      {feuilleMouvement.ouverte ? (
        <FeuilleNouveauMouvement
          brouillon={feuilleMouvement.brouillon}
          onFermer={feuilleMouvement.fermer}
          onCree={feuilleMouvement.fermer}
        />
      ) : null}
    </Screen>
  );
}
