/**
 * L'état vide d'une recherche d'article DANS une feuille.
 *
 * Deux cas, et il ne faut pas les confondre (décision 20) :
 * - rien ne s'appelle ainsi nulle part : on propose de CRÉER l'article (ou on
 *   nomme sa création en file) ;
 * - l'article existe, mais pas dans l'entrepôt de la saisie : on le DIT, sans
 *   jamais proposer de le créer (ce serait un doublon). Qui gère l'assortiment
 *   de cet entrepôt peut l'y rendre disponible ; le geste part au journal, et
 *   la recherche le retrouve aussitôt (`borneDisponible` lit la file).
 *
 * Sans `entrepot`, seul le premier cas existe.
 */
import { useState } from "react";
import { View } from "react-native";
import { PAS_DISPONIBLE_ICI, PERMISSION_GERER_ASSORTIMENT } from "@vente-facile/core";

import { pluriel } from "@/data/accord";
import { articlesAilleurs } from "@/data/articles";
import { useLecture } from "@/data/live";
import { useAssortimentTire } from "@/data/assortiment";
import { useEntrepotsDuMembre } from "@/features/perimetre/use-entrepots";
import { useSession } from "@/session/provider";
import { Button, EmptyState, useToast } from "@/ui";

import { rendreDisponible } from "./actes";
import { phraseDejaEnFile, type PropositionCreation } from "./use-proposition-creation";

export function CreationDepuisRecherche({
  creation,
  terme,
  entrepot,
}: {
  creation: PropositionCreation;
  /** Le terme cherché : sans lui, on ne cherche pas ailleurs. */
  terme?: string;
  /** L'entrepôt de la saisie. */
  entrepot?: { id: string; nom: string } | null;
}) {
  const id = entrepot?.id ?? null;
  const motif = (terme ?? "").trim();
  const tire = useAssortimentTire();
  const { donnees: ailleurs } = useLecture(() => articlesAilleurs(motif, id), {
    tables: ["products", "product_availabilities", "outbox_operations"],
    deps: [motif, id, tire],
  });

  // Sans réponse, rien : proposer la création une seconde avant de dire
  // « il existe ailleurs » ferait appuyer sur le mauvais bouton.
  if (id && motif && ailleurs === null) return null;
  if (entrepot && ailleurs && ailleurs.total > 0) {
    return <ArticlesAilleurs ailleurs={ailleurs} entrepot={entrepot} />;
  }

  return (
    <EmptyState
      variante="carte"
      title="Aucun article ne correspond"
      message={
        creation.dejaEnFile
          ? phraseDejaEnFile(creation.dejaEnFile)
          : creation.action
            ? "Vérifiez l'orthographe, ou créez l'article."
            : "Vérifiez l'orthographe, ou cherchez par son code."
      }
      action={creation.action ?? undefined}
    />
  );
}

function ArticlesAilleurs({
  ailleurs,
  entrepot,
}: {
  ailleurs: { articles: { id: string; nom: string }[]; total: number };
  entrepot: { id: string; nom: string };
}) {
  const toast = useToast();
  const { can } = useSession();
  const { actionnables } = useEntrepotsDuMembre();
  const [envoi, setEnvoi] = useState<string | null>(null);
  const peutGerer =
    can(PERMISSION_GERER_ASSORTIMENT) && actionnables.some((e) => e.id === entrepot.id);

  const autres = ailleurs.total - ailleurs.articles.length;
  const noms = ailleurs.articles.map((a) => a.nom).join(", ");
  const suite = autres > 0 ? ` et ${pluriel(autres, "autre", "autres")}` : "";
  const message = ailleurs.total === 1 ? PAS_DISPONIBLE_ICI : `${noms}${suite}`;

  const rendre = async (article: { id: string; nom: string }) => {
    setEnvoi(article.id);
    try {
      await rendreDisponible(article.id, [entrepot.id]);
      toast.succes(`« ${article.nom} » rendu disponible dans ${entrepot.nom}.`);
    } catch (e) {
      toast.erreur(e instanceof Error ? e.message : "Le geste n'a pas pu être enregistré.");
    } finally {
      setEnvoi(null);
    }
  };

  return (
    <View className="gap-2">
      <EmptyState
        variante="carte"
        title={
          ailleurs.total === 1
            ? `« ${ailleurs.articles[0]?.nom} » : pas disponible dans ${entrepot.nom}`
            : `Pas disponible dans ${entrepot.nom}`
        }
        message={message}
      />
      {peutGerer
        ? ailleurs.articles.map((a) => (
            <Button
              key={a.id}
              variant="outline"
              size="sm"
              loading={envoi === a.id}
              disabled={envoi !== null && envoi !== a.id}
              onPress={() => void rendre(a)}
            >
              {ailleurs.total === 1 ? "Rendre disponible ici" : `Rendre « ${a.nom} » disponible ici`}
            </Button>
          ))
        : null}
    </View>
  );
}
