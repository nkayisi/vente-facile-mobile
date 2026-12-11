/**
 * « Ces articles sont-ils disponibles dans cet entrepôt ? », pour les saisies
 * de stock du terminal (mouvement, livraison, transfert, ajustement,
 * réquisition, devis), et le geste « Rendre disponible ici ».
 *
 * La règle est celle du serveur (décision 10) : une entrée sur un article non
 * disponible est REFUSÉE. On le dit avant l'envoi, en nommant les articles ;
 * pour qui gère l'assortiment de cet entrepôt, un bouton met en file le geste
 * qui les rend disponibles, et la saisie en DÉPEND (`dependances`).
 *
 * ⚠ Jamais au comptoir : le caissier ne gère pas l'assortiment (décision 12).
 */
import { useState } from "react";
import { PERMISSION_GERER_ASSORTIMENT } from "@vente-facile/core";

import { gestesEnFile, indisponiblesDans, useAssortimentTire } from "@/data/assortiment";
import { useLecture } from "@/data/live";
import { useEntrepotsDuMembre } from "@/features/perimetre/use-entrepots";
import { useSession } from "@/session/provider";
import { Banner, useToast } from "@/ui";

import { rendreDisponible } from "./actes";
import { etatDisponibilite, type EtatDisponibilite } from "./disponibilite-en-file";

const AUCUN: EtatDisponibilite = { manquants: [], dependances: [] };

/**
 * L'état de disponibilité de ces articles dans cet entrepôt, relu en base.
 *
 * ⚠ SEULEMENT DANS UN ENTREPÔT QUE LE MEMBRE LIT. Le tirage ne descend les
 * disponibilités que de ses entrepôts de lecture : la destination d'un
 * transfert hors de ce périmètre n'a AUCUNE ligne locale, et tous ses articles
 * se liraient « pas disponibles », transfert fermé sans issue. Là, on ne sait
 * pas : c'est le serveur qui juge à la réception.
 */
export function useDisponibiliteIci(
  ids: readonly string[],
  entrepot: string | null
): EtatDisponibilite {
  const { lisibles } = useEntrepotsDuMembre();
  const ici = entrepot && lisibles.some((e) => e.id === entrepot) ? entrepot : null;
  const cle = [...new Set(ids)].sort().join(",");
  const tire = useAssortimentTire();
  const { donnees } = useLecture(
    async () => {
      if (!ici || !cle) return AUCUN;
      const liste = cle.split(",");
      const [indisponibles, gestes] = await Promise.all([
        indisponiblesDans(liste, ici),
        gestesEnFile(ici),
      ]);
      return etatDisponibilite(liste, indisponibles, gestes);
    },
    { tables: ["product_availabilities", "outbox_operations"], deps: [cle, ici, tire] }
  );
  return ici ? donnees ?? AUCUN : AUCUN;
}

/**
 * Le bandeau qui NOMME les articles indisponibles dans l'entrepôt, et le
 * bouton qui les y rend disponibles pour qui en a le droit.
 */
export function BandeauDisponibilite({
  articles,
  entrepot,
  etat,
}: {
  articles: readonly { id: string; nom: string }[];
  entrepot: { id: string; nom: string } | null;
  etat: EtatDisponibilite;
}) {
  const toast = useToast();
  const { can } = useSession();
  const { actionnables } = useEntrepotsDuMembre();
  const [envoi, setEnvoi] = useState(false);

  if (!entrepot || etat.manquants.length === 0) return null;
  const manquants = new Set(etat.manquants);
  const noms = articles.filter((a) => manquants.has(a.id)).map((a) => a.nom);
  const peutGerer =
    can(PERMISSION_GERER_ASSORTIMENT) && actionnables.some((e) => e.id === entrepot.id);

  const rendre = async () => {
    setEnvoi(true);
    try {
      for (const id of etat.manquants) await rendreDisponible(id, [entrepot.id]);
      toast.succes(`Rendu disponible dans ${entrepot.nom}.`);
    } catch (e) {
      toast.erreur(e instanceof Error ? e.message : "Le geste n'a pas pu être enregistré.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Banner
      tone="warning"
      title={`Pas disponible dans ${entrepot.nom}`}
      message={noms.join(", ")}
      action={
        peutGerer
          ? {
              label: `Rendre disponible dans ${entrepot.nom}`,
              onPress: () => void rendre(),
              loading: envoi,
            }
          : undefined
      }
    />
  );
}
