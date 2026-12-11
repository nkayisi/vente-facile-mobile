/**
 * Les articles d'un entrepôt : ceux qui y sont disponibles, et, pour qui gère
 * son assortiment, ceux qu'on peut y ajouter (décision 7).
 *
 * Trois gestes, tous au journal donc hors ligne :
 * - rendre disponibles les articles choisis (un acte par article) ;
 * - retirer les articles choisis (un acte par PAIRE : un verdict chacun) ;
 * - copier l'assortiment d'un autre entrepôt (ajoute seulement).
 *
 * ⚠ Un article qui porte encore du stock ou du réservé ici ne se choisit pas
 *   pour un retrait : le serveur le refuserait (décision 9).
 *
 * La liste s'AGRANDIT au défilement, elle ne pagine pas : elle se relit dès
 * qu'une table bouge, et une page accumulée serait perdue à chaque tirage.
 */
import { useCallback, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  basculerTout,
  libelleToutSelectionner,
  PERMISSION_GERER_ASSORTIMENT,
} from "@vente-facile/core";

import { pluriel } from "@/data/accord";
import { articlesDeLEntrepot, type ArticleDeLEntrepot } from "@/data/articles";
import { useLecture } from "@/data/live";
import { useAssortimentTire } from "@/data/assortiment";
import {
  copierAssortiment,
  rendreDisponible,
  retirerDisponibilite,
} from "@/features/inventaire/actes";
import { useEntrepotsDuMembre } from "@/features/perimetre/use-entrepots";
import { useSession } from "@/session/provider";
import {
  AppBar,
  Badge,
  Button,
  DataList,
  DataRow,
  ListeChoix,
  Screen,
  SearchInput,
  Segmented,
  Sheet,
  Text,
  VignetteArticle,
  useToast,
} from "@/ui";

const PAGE = 50;
const TABLES = [
  "products",
  "product_availabilities",
  "stocks",
  "units",
  "outbox_operations",
  "pending_product_photos",
];

type Mode = "disponibles" | "a_ajouter";

export default function ArticlesDeLEntrepot() {
  const { id: idParam } = useLocalSearchParams<{ id?: string }>();
  const entrepot = typeof idParam === "string" ? idParam : "";
  const toast = useToast();
  const { can } = useSession();
  const { lisibles, actionnables } = useEntrepotsDuMembre();
  const nom = lisibles.find((e) => e.id === entrepot)?.nom ?? "Entrepôt";
  const gerable =
    can(PERMISSION_GERER_ASSORTIMENT) && actionnables.some((e) => e.id === entrepot);

  const [mode, setMode] = useState<Mode>("disponibles");
  const [recherche, setRecherche] = useState("");
  const [pages, setPages] = useState(1);
  const [choisis, setChoisis] = useState<string[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const [copie, setCopie] = useState(false);

  const charger = useCallback(
    () => articlesDeLEntrepot(entrepot, { mode, recherche, limite: pages * PAGE }),
    [entrepot, mode, recherche, pages]
  );
  const tire = useAssortimentTire();
  const { donnees, chargement } = useLecture(charger, {
    tables: TABLES,
    deps: [entrepot, mode, recherche, pages, tire],
  });

  const elements = donnees?.elements ?? [];
  // Un article qui porte encore du stock ici ne se retire pas : on ne le
  // propose pas au choix plutôt que de le voir refusé au serveur.
  const choisissables = elements.filter((a) => mode === "a_ajouter" || retirable(a));
  const pris = choisis.filter((c) => elements.some((a) => a.id === c));

  const changerMode = (m: Mode) => {
    setMode(m);
    setChoisis([]);
    setPages(1);
  };
  const basculer = (id: string) =>
    setChoisis((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  const appliquer = async () => {
    if (pris.length === 0) return;
    setEnvoi(true);
    const groupe = pris.length > 1;
    try {
      for (const produit of pris) {
        if (mode === "a_ajouter") await rendreDisponible(produit, [entrepot], { groupe });
        else await retirerDisponibilite(produit, entrepot, { groupe });
      }
      toast.succes(
        mode === "a_ajouter"
          ? `${pluriel(pris.length, "article rendu disponible", "articles rendus disponibles")} dans ${nom}.`
          : `${pluriel(pris.length, "retrait mis", "retraits mis")} en file.`
      );
      setChoisis([]);
    } catch (e) {
      toast.erreur(e instanceof Error ? e.message : "Le geste n'a pas pu être enregistré.");
    } finally {
      setEnvoi(false);
    }
  };

  const copier = async (source: string) => {
    setCopie(false);
    const depuis = lisibles.find((e) => e.id === source)?.nom ?? "l'entrepôt choisi";
    try {
      await copierAssortiment(source, entrepot);
      toast.succes(`Copie des articles de ${depuis} mise en file.`);
    } catch (e) {
      toast.erreur(e instanceof Error ? e.message : "La copie n'a pas pu être enregistrée.");
    }
  };

  const rendu = (a: ArticleDeLEntrepot) => {
    const choisi = pris.includes(a.id);
    const ouvert = gerable && (mode === "a_ajouter" || retirable(a));
    return (
      <DataRow
        principal={a.nom}
        secondaire={a.sku}
        vignette={<VignetteArticle uri={a.image} />}
        valeur={
          <Text variant="caption" numeric className="text-muted-foreground">
            {a.stockAffiche ?? "Aucun stock"}
          </Text>
        }
        sousValeur={
          gerable && mode === "disponibles" && !retirable(a)
            ? a.quantite
              ? "Stock restant"
              : "Stock réservé"
            : null
        }
        badge={choisi ? <Badge tone="primary">Choisi</Badge> : undefined}
        selectionne={choisi}
        chevron={false}
        onPress={ouvert ? () => basculer(a.id) : undefined}
      />
    );
  };

  const pasTiree = !chargement && donnees === null;
  const autres = lisibles.filter((e) => e.id !== entrepot);

  return (
    <Screen
      padded={false}
      pied={
        gerable && pris.length > 0 ? (
          <Button fullWidth loading={envoi} onPress={() => void appliquer()}>
            {mode === "a_ajouter"
              ? `Rendre disponible (${pris.length})`
              : `Retirer de ${nom} (${pris.length})`}
          </Button>
        ) : undefined
      }
    >
      <AppBar
        title={`Articles · ${nom}`}
        subtitle={donnees ? pluriel(donnees.total, "article", "articles") : undefined}
      />
      <DataList
        donnees={elements}
        cle={(a) => a.id}
        rendu={rendu}
        chargement={chargement && elements.length === 0}
        onFin={
          donnees && elements.length < donnees.total ? () => setPages((p) => p + 1) : undefined
        }
        enTete={
          <View className="gap-3 px-4 pb-3 pt-2">
            {gerable ? (
              <Segmented
                options={[
                  { valeur: "disponibles", label: "Disponibles", icon: "Package" },
                  { valeur: "a_ajouter", label: "À ajouter", icon: "Plus" },
                ]}
                valeur={mode}
                onChange={(v) => changerMode(v as Mode)}
              />
            ) : null}
            <SearchInput
              valeur={recherche}
              onChange={(v) => {
                setRecherche(v);
                setPages(1);
              }}
              placeholder="Nom, code ou code-barres..."
            />
            {gerable && choisissables.length > 1 ? (
              <View className="flex-row flex-wrap items-center justify-between gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onPress={() => setChoisis(basculerTout(choisissables, pris))}
                >
                  {libelleToutSelectionner(choisissables, pris)}
                </Button>
                {mode === "a_ajouter" && autres.length > 0 ? (
                  <Button size="sm" variant="outline" leftIcon="ArrowLeftRight" onPress={() => setCopie(true)}>
                    Copier d&apos;un entrepôt
                  </Button>
                ) : null}
              </View>
            ) : mode === "a_ajouter" && gerable && autres.length > 0 ? (
              <Button size="sm" variant="outline" leftIcon="ArrowLeftRight" onPress={() => setCopie(true)}>
                Copier d&apos;un entrepôt
              </Button>
            ) : null}
          </View>
        }
        vide={etatVide(pasTiree, recherche, mode, () => setRecherche(""))}
      />
      {copie ? (
        <Sheet ouvert onFermer={() => setCopie(false)} titre={`Copier dans ${nom}`}>
          <ListeChoix
            options={autres.map((e) => ({ valeur: e.id, label: e.nom }))}
            valeur={null}
            onChoisir={(v) => {
              if (v) void copier(v);
            }}
            messageVide="Aucun autre entrepôt."
          />
        </Sheet>
      ) : null}
    </Screen>
  );
}

type EtatVide = Parameters<typeof DataList>[0]["vide"];

/** Ce que la liste dit quand elle est vide, la cause la plus forte d'abord. */
function etatVide(
  pasTiree: boolean,
  recherche: string,
  mode: Mode,
  effacerRecherche: () => void
): EtatVide {
  if (pasTiree) {
    return {
      icon: "RefreshCw",
      titre: "Pas encore synchronisé",
      message: "Synchronisez ce terminal pour voir les articles de cet entrepôt.",
    };
  }
  if (recherche.trim()) {
    return {
      icon: "Search",
      titre: "Aucun résultat",
      action: { label: "Effacer la recherche", onPress: effacerRecherche },
    };
  }
  if (mode === "disponibles") return { icon: "Package", titre: "Aucun article disponible ici" };
  return { icon: "Package", titre: "Tous les articles sont déjà disponibles ici" };
}

/** Un article se retire tant qu'il ne porte ni stock ni réservé ici. */
function retirable(a: ArticleDeLEntrepot): boolean {
  return !a.quantite && !a.reserve;
}
