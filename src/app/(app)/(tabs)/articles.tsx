/**
 * Produits. Miroir de `app/dashboard/products/page.tsx`.
 *
 * **Premier écran-liste, donc premier à appliquer la convention 11 : pas de
 * `Screen scroll`.** `DataList` encapsule une `FlashList`, et une `FlashList`
 * imbriquée dans un `ScrollView` casse la virtualisation SANS lever d'erreur -
 * mesuré sur l'émulateur, le geste part à la liste interne et la page ne défile
 * plus. L'en-tête de page passe donc par `enTete`.
 *
 * Écart au web assumé, à lister dans la check-list de parité : le back-office
 * garde ici un tableau de huit colonnes qu'il fait défiler horizontalement à
 * 390 points. Un tableau à colonnes ne se lit pas au pouce, et un défilement
 * horizontal dans une page qui défile déjà verticalement est un piège. On rend
 * la même information dans la grammaire de rangée : identité à gauche (nom,
 * SKU, catégorie), mesure à droite (stock lisible, prix).
 */
import { useCallback, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { formatPrice } from "@vente-facile/core";

import { compteursRubriques, listeArticles, type ArticleListe } from "@/data/articles";
import { usePerimetreCatalogue } from "@/features/perimetre/use-perimetre-catalogue";
import { useLecture } from "@/data/live";
import { useAssortimentTire } from "@/data/assortiment";
import { FeuilleImportArticles } from "@/features/inventaire/feuille-import";
import { useSession } from "@/session/provider";
import {
  phraseDejaEnFile,
  usePropositionCreation,
} from "@/features/inventaire/use-proposition-creation";
import {
  Badge,
  Button,
  DataList,
  DataRow,
  Mesure,
  PageHeader,
  Screen,
  SearchInput,
  useListeFiche,
  VignetteArticle,
} from "@/ui";
import { FicheArticle } from "@/features/inventaire/fiche-article";

// `pending_product_photos` : une photo prise ici s'affiche dans la liste dès
// qu'elle est rangée (`data/image-article.ts`), pas au prochain tirage.
const TABLES = [
  "products",
  "categories",
  "brands",
  "units",
  "stocks",
  "pending_product_photos",
  "product_availabilities",
];
const PAGE = 50;

export default function Articles() {
  // Sur un grand écran, la fiche s'ouvre à droite et la liste reste là.
  // Voir `ui/liste-fiche.tsx`.
  const listeFiche = useListeFiche({
    chemin: (id) => `/article/${id}`,
    Fiche: FicheArticle,
    vide: {
      icon: "Package",
      titre: "Choisissez un article",
      message: "Sa fiche s'ouvre ici, la liste reste à côté.",
    },
    bords: [],
  });
  const { can } = useSession();
  const [recherche, setRecherche] = useState("");
  const [importOuvert, setImportOuvert] = useState(false);
  // Un import réussi écrit dans `products` côté SERVEUR : la table locale ne
  // bouge qu'au prochain tirage, et `useLecture` n'a donc rien à écouter. Ce
  // compteur force la relecture, et la feuille dit d'aller synchroniser.
  const [apresImport, setApresImport] = useState(0);

  // Le catalogue est BORNÉ au périmètre du membre, comme au back-office : un
  // caissier de WH-MAIN ne voit pas un article stocké au seul WH-NORD.
  const entrepotsCatalogue = usePerimetreCatalogue();
  // La liste s'AGRANDIT au défilement (cinquante de plus à chaque fois), elle
  // ne pagine pas : elle se relit dès qu'une table bouge.
  const [pages, setPages] = useState(1);
  const charger = useCallback(
    () => listeArticles({ recherche, limite: pages * PAGE, entrepotsCatalogue }),
    [recherche, entrepotsCatalogue, pages]
  );
  const tire = useAssortimentTire();
  const { donnees, chargement } = useLecture(charger, {
    tables: TABLES,
    deps: [recherche, apresImport, pages, tire],
  });
  const { donnees: compteurs } = useLecture(compteursRubriques, { tables: TABLES, deps: [tire] });

  const articles = donnees?.elements ?? [];
  const proposer = usePropositionCreation();
  // Un article qui existe hors du périmètre ne se recrée pas : ce serait un
  // doublon (décision 20).
  const ailleurs = donnees?.ailleurs ?? 0;
  const creation = recherche.trim() && ailleurs === 0 ? proposer(recherche) : null;
  const total = donnees?.total ?? 0;

  const enTete = (
    <View className="gap-4 px-4 pb-3 pt-2">
      <PageHeader
        title="Produits"
        count={{ n: total, label: total > 1 ? "produits au total" : "produit au total" }}
        actions={
          <>
            {/* ┌──────────────────────────────────────────────────────────┐
                │ L'IMPORT NE RESTE PLUS AU SEUL BACK-OFFICE.              │
                │                                                          │
                │ Le bouton était DÉSACTIVÉ, au motif que relire des       │
                │ erreurs ligne à ligne se fait au clavier. C'est vrai du  │
                │ CONFORT, et faux du besoin : un marchand qui n'a qu'un   │
                │ téléphone ne pouvait pas garnir son catalogue du tout.   │
                │ La feuille le dit - le back-office reste plus            │
                │ confortable - au lieu de fermer la porte.                │
                │                                                          │
                │ Le classeur est lu par le SERVEUR : ses règles (codes    │
                │ déjà pris, plafond du plan, catégories créées au         │
                │ passage) ne sont pas recopiées ici.                      │
                └──────────────────────────────────────────────────────────┘ */}
            {can("products.create") ? (
              <Button
                variant="outline"
                size="sm"
                leftIcon="Upload"
                onPress={() => setImportOuvert(true)}
              >
                Importer les Produits
              </Button>
            ) : undefined}
            {can("products.create") ? (
              <Button
                size="sm"
                leftIcon="Plus"
                onPress={() => router.push("/article/nouveau")}
              >
                Nouveau produit
              </Button>
            ) : undefined}
          </>
        }
      />

      {/* Liens rapides de rubrique, avec leur compteur en pastille grise. */}
      <View className="flex-row flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          leftIcon="FolderTree"
          onPress={() => router.push("/referentiel")}
        >
          {`Catégories  ${compteurs?.categories ?? 0}`}
        </Button>
        <Button
          variant="outline"
          size="sm"
          leftIcon="Tag"
          onPress={() => router.push("/referentiel")}
        >
          {`Marques  ${compteurs?.marques ?? 0}`}
        </Button>
        <Button
          variant="outline"
          size="sm"
          leftIcon="Ruler"
          onPress={() => router.push("/referentiel")}
        >
          {`Unités  ${compteurs?.unites ?? 0}`}
        </Button>
      </View>

      <SearchInput
        valeur={recherche}
        onChange={(v) => {
          setRecherche(v);
          setPages(1);
        }}
        placeholder="Rechercher par nom, SKU ou code-barres..."
      />
    </View>
  );

  const rendu = (a: ArticleListe) => (
    <DataRow
      // La photo si l'article en porte une, l'icône colis sinon : la majorité
      // n'en a pas, et le repli doit rester identique partout.
      vignette={<VignetteArticle uri={a.image} />}
      principal={a.nom}
      secondaire={[a.sku, a.categorie].filter(Boolean).join(" · ") || null}
      badge={a.actif ? undefined : <Badge tone="neutral">Inactif</Badge>}
      valeur={a.prix ? <Mesure value={formatPrice(a.prix)} tone="primary" /> : undefined}
      // `null` ne se lit JAMAIS comme zéro : un produit non suivi affiche « - »,
      // comme le back-office, et surtout pas « 0 » qui affirmerait une rupture.
      sousValeur={a.stockAffiche ?? (a.suitLeStock ? "-" : "Non suivi")}
      onPress={() => listeFiche.ouvrir(a.id)}
      selectionne={listeFiche.selection === a.id}
    />
  );

  return listeFiche.rendre(
    <Screen edges={[]} padded={false}>
      <DataList
        selection={listeFiche.selection}
        donnees={articles}
        cle={(a) => a.id}
        rendu={rendu}
        enTete={enTete}
        chargement={chargement && articles.length === 0}
        onFin={articles.length < total ? () => setPages((p) => p + 1) : undefined}
        vide={{
          icon: "Package",
          titre: recherche
            ? ailleurs > 0
              ? "Pas disponible dans vos entrepôts"
              : "Aucun produit trouvé"
            : "Aucun produit",
          message: recherche
            ? ailleurs > 0
              ? undefined
              : creation?.dejaEnFile
                ? phraseDejaEnFile(creation.dejaEnFile)
                : "Aucun produit ne correspond à vos critères de recherche."
            : "Commencez par ajouter votre premier produit.",
          // Une recherche vide propose de créer ce qu'on vient de chercher,
          // pré-rempli : le vendeur ne retape rien.
          action: creation?.action ?? undefined,
        }}
      />

      {/* Rendue CONDITIONNELLEMENT : chaque ouverture est un montage, donc un
          formulaire vierge, sans effet de remise à zéro à tenir en phase. */}
      {importOuvert ? (
        <FeuilleImportArticles
          ouvert
          onFermer={() => setImportOuvert(false)}
          onImporte={() => setApresImport((n) => n + 1)}
        />
      ) : null}
    </Screen>
  );
}
