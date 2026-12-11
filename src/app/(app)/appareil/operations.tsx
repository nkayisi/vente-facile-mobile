/**
 * Opérations à corriger.
 *
 * L'ancienne application n'affichait qu'un compteur d'échecs. Le caissier
 * voyait « 3 » sans savoir lesquelles, ni pourquoi, ni quoi faire : il ne
 * pouvait que réessayer, indéfiniment, une opération que le serveur refuserait
 * toujours.
 *
 * Ici chaque refus porte son motif en clair et deux issues : corriger, ou
 * abandonner en connaissance de cause.
 */
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";

import { accord, pluriel } from "@/data/accord";
import { dateHeureCourteFr } from "@/data/dates";
import { conseilDuRefus } from "@/features/sync/conseils-refus";
import { bloquees, discard, quarantined } from "@/sync";
import type { OutboxOperation } from "@/db/schema";
import {
  Flux,
  AlertDialog,
  AppBar,
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  Screen,
  Text,
} from "@/ui";

/**
 * Le nom de l'acte, en français, pour LES TRENTE-HUIT.
 *
 * Neuf y figuraient, pour trente-huit actes : les autres
 * s'affichaient sous leur code technique (« inventory_session.validate »), sur
 * l'écran même où le marchand doit décider quoi faire d'une opération refusée.
 */
const KIND_LABELS: Record<string, string> = {
  "sale.create": "Vente",
  "sale.add_payment": "Règlement de facture",
  "sale.cancel": "Annulation de vente",
  "register_session.open": "Ouverture de caisse",
  "register_session.close": "Clôture de caisse",
  "customer.create": "Nouveau client",
  "customer.record_payment": "Règlement client",
  "customer.adjust_balance": "Ajustement de solde client",
  "stock_movement.create": "Mouvement de stock",
  "stock_movement.bulk_create": "Approvisionnement de masse",
  "stock.unpack": "Déconditionnement",
  "stock_transfer.create": "Transfert de stock",
  "stock_transfer.approve": "Approbation de transfert",
  "stock_transfer.ship": "Expédition de transfert",
  "stock_transfer.receive": "Réception de transfert",
  "stock_transfer.cancel": "Annulation de transfert",
  "stock_adjustment.create": "Ajustement de stock",
  "stock_adjustment.approve": "Approbation d'ajustement",
  "stock_adjustment.reject": "Rejet d'ajustement",
  "sale_return.create": "Retour de vente",
  "sale_return.approve": "Approbation de retour",
  "sale_return.reject": "Rejet de retour",
  "quotation.create": "Devis",
  "quotation.convert": "Conversion de devis",
  "inventory_session.create": "Session d'inventaire",
  "inventory_session.start": "Démarrage d'inventaire",
  "inventory_session.count": "Comptage d'inventaire",
  "inventory_session.submit": "Soumission d'inventaire",
  "inventory_session.validate": "Validation d'inventaire",
  "inventory_session.cancel": "Annulation d'inventaire",
  "product.create": "Nouvel article",
  "category.create": "Nouvelle catégorie",
  "brand.create": "Nouvelle marque",
  "unit.create": "Nouvelle unité",
  "category.update": "Modification de catégorie",
  "brand.update": "Modification de marque",
  "unit.update": "Modification d'unité",
  "product.update": "Modification d'article",
  "product.make_available": "Article rendu disponible",
  "product.withdraw": "Article retiré d'un entrepôt",
  "stock_batch.date": "Dates de péremption renseignées",
  "stock_batch.correct": "Lot corrigé",
  "warehouse.copy_assortment": "Copie des articles d'un entrepôt",
  "customer.update": "Modification de client",
  "expense.create": "Dépense",
  "expense.submit": "Soumission de dépense",
  "expense.approve": "Approbation de dépense",
  "expense.reject": "Rejet de dépense",
  "expense.pay": "Paiement de dépense",
  "expense.cancel": "Annulation de dépense",
  "cash_movement.create": "Mouvement de caisse",
  "cash_movement.cancel": "Annulation de mouvement de caisse",
  "income_category.create": "Nouveau type d'entrée",
  "expense_category.create": "Nouvelle catégorie de dépense",
  "income_category.update": "Modification d'un type d'entrée",
  "expense_category.update": "Modification d'une catégorie de dépense",
  "requisition.create": "Réquisition de produits",
  "requisition.submit": "Soumission d'une réquisition",
  "requisition.cancel": "Annulation d'une réquisition",
  "requisition.approve": "Approbation d'une réquisition",
  "requisition.reject": "Rejet d'une réquisition",
};

/** Ce qu'on peut dire d'une opération sans ouvrir son contenu. */
function resume(op: OutboxOperation): string | null {
  try {
    const p = JSON.parse(op.payload) as Record<string, unknown>;
    if (typeof p.reference === "string") return p.reference;
    if (Array.isArray(p.items)) return pluriel(p.items.length, "article", "articles");
    if (p.amount) return String(p.amount);
    // Dernier recours : le NOM. Sans lui, une création de référentiel refusée
    // s'affichait sans rien qui l'identifie, sur l'écran même où le marchand
    // doit décider quoi en faire.
    if (typeof p.name === "string" && p.name) return p.name;
    return null;
  } catch {
    return null;
  }
}

export default function Operations() {
  const [rows, setRows] = useState<OutboxOperation[]>([]);
  const [enBlocage, setEnBlocage] = useState<OutboxOperation[]>([]);

  const refresh = useCallback(async () => {
    const [refusees, bloqueesRows] = await Promise.all([quarantined(), bloquees()]);
    setRows(refusees);
    setEnBlocage(bloqueesRows);
  }, []);
  useEffect(() => void refresh(), [refresh]);
  useFocusEffect(useCallback(() => void refresh(), [refresh]));

  // `Alert.alert` a ete remplace par notre `AlertDialog` : le natif ignore le
  // theme sombre, ignore la police, ne sait pas rendre un montant en chiffres
  // tabulaires, et son bouton destructif n'est rouge que sur iOS. Une decision
  // irreversible ne peut pas etre le seul ecran a ne pas ressembler a
  // l'application.
  const [aAbandonner, setAAbandonner] = useState<OutboxOperation | null>(null);
  const [abandonEnCours, setAbandonEnCours] = useState(false);

  const confirmerAbandon = useCallback(async () => {
    if (!aAbandonner) return;
    setAbandonEnCours(true);
    try {
      await discard(aAbandonner.id);
      await refresh();
      setAAbandonner(null);
    } finally {
      setAbandonEnCours(false);
    }
  }, [aAbandonner, refresh]);


  if (rows.length === 0 && enBlocage.length === 0) {
    return (
      <Screen padded={false}>
        <AppBar title="Opérations à corriger" />
        <EmptyState
          icon="CheckCircle2"
          title="Rien à corriger"
          message="Toutes vos opérations sont parties, ou attendent le réseau."
        />
      </Screen>
    );
  }

  return (
    /* `AppBar` plutôt qu'un titre dans le corps : on arrive ici depuis le
       tiroir ou depuis le bandeau de l'écran Synchronisation, et il n'y avait
       aucun chemin de retour. Le décompte reste dans le CORPS et non en
       sous-titre : « Le serveur a refusé 3 opérations. Elles ne repartiront
       pas d'elles-mêmes. » se ferait tronquer sur la ligne unique d'une barre,
       et c'est la seconde phrase qui dit quoi faire. */
    <Screen scroll padded={false}>
      <AppBar title="Opérations à corriger" />
      <View className="p-4">
        <View className="mb-5">
          <Text variant="muted">
            {rows.length > 0
              ? // Le verbe et le pronom suivent le NOMBRE : « 1 opération. Elles
                // ne repartiront pas » a été relevé sur l'émulateur le 2026-11-14.
                `Le serveur a refusé ${pluriel(rows.length, "opération", "opérations")}. ${accord(
                  rows.length,
                  "Elle ne repartira pas d'elle-même.",
                  "Elles ne repartiront pas d'elles-mêmes."
                )}`
              : "Aucune opération refusée."}
          </Text>
        </View>

        {/* ┌────────────────────────────────────────────────────────────────────┐
            │ BLOQUÉ N'EST PAS REFUSÉ, ET LA DIFFÉRENCE CHANGE CE QU'ON FAIT.   │
            │                                                                    │
            │ Une opération refusée est définitive : le serveur la refusera      │
            │ toujours, il faut la corriger ou l'abandonner. Une opération       │
            │ bloquée attend un DROIT ou un ABONNEMENT, et repartira d'elle-même │
            │ dès qu'il sera là. Les confondre ferait abandonner des ventes qui  │
            │ n'attendaient qu'une permission.                                   │
            │                                                                    │
            │ L'écran ne lisait que la quarantaine : une opération bloquée       │
            │ restait invisible, et le compteur d'attente ne descendait jamais   │
            │ sans qu'on sache pourquoi.                                         │
            └────────────────────────────────────────────────────────────────────┘ */}
        {enBlocage.length > 0 ? (
          <View className="mb-5">
            <Text variant="h4" className="mb-2">
              {`En attente d'un droit (${enBlocage.length})`}
            </Text>
            <Text variant="muted" className="mb-3">
              Elles repartiront seules dès que la permission sera accordée ou
              l'abonnement réglé. Rien n'est perdu.
            </Text>
            <Flux>
            {enBlocage.map((op) => (
              <View key={op.id}>
                <Card>
                  <View className="mb-2 flex-row items-start justify-between">
                    <View className="flex-1 pr-3">
                      <Text variant="label">{KIND_LABELS[op.kind] ?? op.kind}</Text>
                      {resume(op) ? (
                        <Text variant="caption" className="mt-0.5">
                          {resume(op)}
                        </Text>
                      ) : null}
                    </View>
                    <Badge tone="warning">bloquée</Badge>
                  </View>
                  <Divider />
                  <Text variant="bodySmall" className="mt-3">
                    {op.lastError ?? "Motif inconnu."}
                  </Text>
                  <Text variant="caption" className="mt-1">
                    {dateHeureCourteFr(op.occurredAt)}
                  </Text>
                </Card>
              </View>
            ))}
            </Flux>
          </View>
        ) : null}

        <Flux>
        {rows.map((op) => (
          <View key={op.id}>
            <Card>
              <View className="mb-2 flex-row items-start justify-between">
                <View className="flex-1 pr-3">
                  <Text variant="label">{KIND_LABELS[op.kind] ?? op.kind}</Text>
                  {resume(op) ? (
                    <Text variant="caption" className="mt-0.5">
                      {resume(op)}
                    </Text>
                  ) : null}
                </View>
                <Badge tone="destructive">refusée</Badge>
              </View>

              <Divider />

              <Text variant="bodySmall" className="mt-3">
                {op.lastError ?? "Motif inconnu."}
              </Text>
              {/* Le motif dit pourquoi ; le conseil dit quoi faire. Sans lui,
                  « Abandonner » restait la seule issue lisible. */}
              {conseilDuRefus(op.errorCode, op.kind) ? (
                <Text variant="caption" className="mt-2">
                  {conseilDuRefus(op.errorCode, op.kind)}
                </Text>
              ) : null}
              <Text variant="caption" className="mt-1">
                {dateHeureCourteFr(op.occurredAt)}
              </Text>

              <View className="mt-3">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon="Trash2"
                  onPress={() => setAAbandonner(op)}
                >
                  Abandonner
                </Button>
              </View>
            </Card>
          </View>
        ))}
        </Flux>
            <AlertDialog
          ouvert={aAbandonner !== null}
          titre="Abandonner cette opération ?"
          message={
            aAbandonner
              ? `${KIND_LABELS[aAbandonner.kind] ?? aAbandonner.kind}` +
                `${resume(aAbandonner) ? ` · ${resume(aAbandonner)}` : ""}\n\n` +
                "Elle ne sera jamais envoyée. Si c'était une vente encaissée, " +
                "le paiement restera sans trace au serveur."
              : undefined
          }
          confirmer="Abandonner"
          annuler="Garder"
          destructif
          enCours={abandonEnCours}
          onConfirmer={() => void confirmerAbandon()}
          onAnnuler={() => setAAbandonner(null)}
        />
      </View>
    </Screen>
  );
}
