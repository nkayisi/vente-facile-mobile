/**
 * Un code scanné qu'aucun article ne porte.
 *
 * Le web : « Aucun article ne porte le code X. », avec de quoi créer l'article
 * et une croix. Un code porté par un article d'un AUTRE entrepôt se dit
 * autrement (`PAS_DISPONIBLE_ICI`), sans rien proposer. Sans ce bandeau, un scan inconnu ne faisait RIEN au comptoir :
 * le caissier rescannait, puis concluait que le lecteur était en panne.
 */
import { PAS_DISPONIBLE_ICI } from "@vente-facile/core";

import { useLecture } from "@/data/live";
import { preRemplissageDeCreation } from "@/data/terme-creation";
import {
  phraseDejaEnFile,
  usePropositionCreation,
} from "@/features/inventaire/use-proposition-creation";
import { Banner } from "@/ui";

import { articleConnuParCode } from "./catalogue";

/**
 * L'article vendable qui porte ce code dans un AUTRE entrepôt, relu en base.
 * `undefined` tant que la lecture n'a pas répondu POUR CE CODE.
 */
export function useArticleAilleurs(code: string | null) {
  const { donnees } = useLecture(
    async () => ({ code, article: code ? await articleConnuParCode(code) : null }),
    { tables: ["products", "product_variants"], deps: [code] }
  );
  return donnees && donnees.code === code ? donnees.article : undefined;
}

export function BandeauCodeIntrouvable({
  code,
  entrepot = null,
  onFermer,
}: {
  code: string;
  /** L'entrepôt de la caisse : l'article créé y naît disponible. */
  entrepot?: string | null;
  onFermer: () => void;
}) {
  const proposer = usePropositionCreation();
  const ailleurs = useArticleAilleurs(code);
  // Rien tant qu'on ne sait pas : annoncer « aucun article » puis se
  // reprendre ferait d'abord proposer de créer un doublon.
  if (ailleurs === undefined) return null;
  // L'article existe, mais pas dans cet entrepôt : on le DIT, sans aucun
  // bouton (décision 12). Le créer ferait un doublon de son code-barres.
  if (ailleurs) {
    return (
      <Banner
        tone="warning"
        title={ailleurs.name}
        message={PAS_DISPONIBLE_ICI}
        onFermer={onFermer}
      />
    );
  }
  const { action, dejaEnFile } = proposer(code, { scanne: true, entrepot });
  return (
    <Banner
      tone="warning"
      title={`Aucun article ne porte le code ${code}.`}
      message={dejaEnFile ? phraseDejaEnFile(dejaEnFile) : undefined}
      action={action ?? undefined}
      onFermer={onFermer}
    />
  );
}

/**
 * Un terme tapé à la main qui a la forme d'un code-barres (8 à 14 chiffres),
 * la règle du web pour l'Entrée de sa recherche. Un nom introuvable, lui, se
 * dit par la grille vide : il n'a rien d'un code.
 */
export function aLaFormeDUnCode(terme: string): boolean {
  return preRemplissageDeCreation(terme)?.champ === "code_barres";
}
