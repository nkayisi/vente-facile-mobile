/**
 * La section « Disponibilité » de la fiche d'un article : où il se vend et
 * se stocke, entrepôt par entrepôt, et les deux gestes pour qui gère
 * l'assortiment de l'entrepôt (décision 7).
 *
 * Les gestes partent au journal (`product.make_available`, un
 * `product.withdraw` par paire), donc hors ligne ; la table tirée ne bouge
 * qu'au tirage, et c'est le dernier geste en file qui fait foi entre-temps.
 */
import { useCallback, useState } from "react";
import { View } from "react-native";
import { PERMISSION_GERER_ASSORTIMENT } from "@vente-facile/core";

import { lireDisponibiliteArticle, useAssortimentTire } from "@/data/assortiment";
import { libelleEnvoi } from "@/data/envoi";
import { useLecture } from "@/data/live";
import { useEntrepotsDuMembre } from "@/features/perimetre/use-entrepots";
import { useSession } from "@/session/provider";
import { Badge, Button, Card, CardHeader, Divider, Text, useToast } from "@/ui";

import { rendreDisponible, retirerDisponibilite } from "./actes";
import { gestesDeLArticle, lignesDisponibilite, type LigneDisponibilite } from "./disponibilite-article";

const TABLES = ["product_availabilities", "stocks", "warehouses", "outbox_operations"];

export function SectionDisponibilite({ produit }: { produit: string }) {
  const toast = useToast();
  const { can } = useSession();
  const { lisibles, actionnables } = useEntrepotsDuMembre();
  const [envoi, setEnvoi] = useState<string | null>(null);

  const charger = useCallback(() => lireDisponibiliteArticle(produit), [produit]);
  const tire = useAssortimentTire();
  const { donnees } = useLecture(charger, { tables: TABLES, deps: [produit, tire] });

  // Table pas encore tirée : rien, plutôt que « disponible nulle part ».
  if (!donnees) return null;

  const peut = can(PERMISSION_GERER_ASSORTIMENT);
  const lignes = lignesDisponibilite({
    entrepots: lisibles,
    disponibles: donnees.disponibles,
    stocks: donnees.stocks,
    gestes: gestesDeLArticle(produit, donnees.ajouts, donnees.retraits),
    gerables: new Set(peut ? actionnables.map((e) => e.id) : []),
  });
  if (lignes.length === 0) return null;

  const geste = async (ligne: LigneDisponibilite) => {
    setEnvoi(ligne.id);
    try {
      if (ligne.disponible) {
        await retirerDisponibilite(produit, ligne.id);
        toast.succes(`Retrait de ${ligne.nom} mis en file.`);
      } else {
        await rendreDisponible(produit, [ligne.id]);
        toast.succes(`Rendu disponible dans ${ligne.nom}.`);
      }
    } catch (e) {
      toast.erreur(e instanceof Error ? e.message : "Le geste n'a pas pu être enregistré.");
    } finally {
      setEnvoi(null);
    }
  };

  const disponiblesIci = lignes.filter((l) => l.disponible).length;

  return (
    <Card>
      <CardHeader
        title="Disponibilité"
        right={
          <Text variant="caption" numeric>
            {`${disponiblesIci} / ${lignes.length}`}
          </Text>
        }
      />
      <View>
        {lignes.map((l, i) => {
          const attente = l.enFile ? libelleEnvoi(l.envoi ?? undefined) : null;
          return (
            <View key={l.id}>
              {i > 0 ? <Divider /> : null}
              <View className="gap-2 py-2">
                <View className="flex-row flex-wrap items-center gap-2">
                  <Text variant="bodySmall" numberOfLines={1} className="min-w-0 flex-1">
                    {l.actif ? l.nom : `${l.nom} (inactif)`}
                  </Text>
                  <Badge tone={l.disponible ? "success" : "neutral"}>
                    {l.disponible ? "Disponible" : "Pas disponible"}
                  </Badge>
                  {attente ? <Badge tone={attente.ton}>{attente.court}</Badge> : null}
                </View>
                {l.gerable && !l.enFile ? (
                  <View className="flex-row items-center justify-end gap-2">
                    {l.disponible && l.motifRetrait ? (
                      <Text variant="caption" className="min-w-0 flex-1 text-muted-foreground">
                        {l.motifRetrait}
                      </Text>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      loading={envoi === l.id}
                      disabled={
                        (envoi !== null && envoi !== l.id) ||
                        (l.disponible && l.motifRetrait !== null)
                      }
                      onPress={() => void geste(l)}
                    >
                      {l.disponible ? "Retirer" : "Rendre disponible"}
                    </Button>
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}
