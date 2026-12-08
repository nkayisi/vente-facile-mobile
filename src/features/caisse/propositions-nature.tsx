/**
 * Les catégories de dépense dont la NATURE reste à confirmer.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE SERVEUR PROPOSE, LE PROPRIÉTAIRE TRANCHE.                             │
 * │                                                                          │
 * │ Au passage à la nature, toutes les catégories existantes sont devenues   │
 * │ des CHARGES - c'est ce qu'elles valaient pour le bénéfice jusque-là. Le  │
 * │ serveur a seulement SIGNALÉ celles dont le nom évoque un achat de        │
 * │ marchandises, un retrait du propriétaire ou un équipement. Rien ne       │
 * │ bascule seul : une catégorie qui quitterait les charges sans qu'on le    │
 * │ voie ferait remonter le bénéfice net sans explication.                   │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * Deux gestes, et les deux écrivent la nature : c'est l'écriture explicite qui
 * efface la proposition au serveur. « Garder : Charge » est un choix, pas une
 * absence de choix.
 */
import { useState } from "react";
import { View } from "react-native";
import { libelleNature, type NatureDepense } from "@vente-facile/core";

import { trancherNatureCategorie } from "@/features/caisse/actes";
import type { CategorieFusionnee } from "@/features/caisse/categorie";
import { pluriel } from "@/data/accord";
import { Button, Card, Divider, Pastille, Text, useToast } from "@/ui";

export function PropositionsDeNature({
  categories,
}: {
  /** Les catégories de dépense portant une `natureProposee`. */
  categories: CategorieFusionnee[];
}) {
  const toast = useToast();
  const [enCours, setEnCours] = useState<string | null>(null);

  const trancher = async (fiche: CategorieFusionnee, nature: NatureDepense) => {
    setEnCours(fiche.id);
    try {
      await trancherNatureCategorie(fiche, nature);
    } catch (e) {
      toast.erreur(
        e instanceof Error ? e.message : "Le choix n'a pas pu être enregistré."
      );
    } finally {
      setEnCours(null);
    }
  };

  if (categories.length === 0) return null;

  return (
    <Card className="gap-3 border border-warning/40">
      <Text variant="label">
        {pluriel(categories.length, "catégorie à vérifier", "catégories à vérifier")}
      </Text>
      {categories.map((c, i) => {
        const proposee = c.natureProposee!;
        return (
          <View key={c.id} className="gap-2">
            {i > 0 ? <Divider /> : null}
            <View className="flex-row items-center gap-2">
              <Pastille couleur={c.couleur} taille={10} />
              <Text variant="body" className="flex-1 font-sans-medium" numberOfLines={2}>
                {c.nom}
              </Text>
            </View>
            <View className="flex-row flex-wrap gap-2">
              <Button
                size="sm"
                loading={enCours === c.id}
                disabled={enCours !== null && enCours !== c.id}
                onPress={() => void trancher(c, proposee)}
              >
                {`Confirmer : ${libelleNature(proposee)}`}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={enCours !== null}
                onPress={() => void trancher(c, "charge")}
              >
                Garder : Charge
              </Button>
            </View>
          </View>
        );
      })}
    </Card>
  );
}
