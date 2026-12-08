/**
 * Rapport financier VENTILÉ par entrepôt, caisse comprise. **Miroir de
 * `app/dashboard/reports/by-warehouse/page.tsx`.**
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ UNE RUBRIQUE, PAS UN NEUVIÈME ONGLET.                                   │
 * │                                                                          │
 * │ Les huit onglets de « Rapports & statistiques » se FILTRENT par dépôt :  │
 * │ on en lit un à la fois. Comparer deux boutiques demandait de changer le  │
 * │ filtre, de relever les chiffres à la main et de les additionner soi-même │
 * │ - avec le risque d'additionner deux devises. C'est T6 du retour de test, │
 * │ et c'est le même rangement que les créances.                             │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ Comme les huit onglets, il EXIGE le réseau : ses agrégats viennent du
 * serveur, dont les définitions sont subtiles (périmètre par rôle, caisse
 * DÉRIVÉE par trois chemins, conversions au taux figé sur chaque pièce). Les
 * recalculer ici donnerait deux chiffres pour le même établissement, et le
 * marchand n'aurait aucun moyen de savoir lequel croire.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { ApiError } from "@/api/errors";
import { bornesRapport, type PeriodeRapport } from "@/data/periodes-rapports";
import {
  chargerRapportEntrepots,
  ID_SANS_ENTREPOT,
  type LigneEntrepot,
  type RapportEntrepots,
} from "@/data/rapport-entrepots";
import { useMonnaie } from "@/data/devises";
import { useEnLigne } from "@/data/reseau";
import { useSession } from "@/session/provider";
import {
  AppBar, Banner, Card, CardHeader, Screen, Segmented, Spinner, StatStrip,
  StatStripItem, Tableau, type ColonneTableau,
} from "@/ui";

/** Les trois fenêtres glissantes, celles que le serveur emboîte. */
const FENETRES: { valeur: PeriodeRapport; label: string }[] = [
  { valeur: "last_7_days", label: "7 jours" },
  { valeur: "last_30_days", label: "30 jours" },
  { valeur: "last_12_months", label: "12 mois" },
];

export default function RapportEntrepotsEcran() {
  const { snapshot } = useSession();
  const money = useMonnaie();
  const enLigne = useEnLigne();

  const [fenetre, setFenetre] = useState<PeriodeRapport>("last_30_days");
  const [donnees, setDonnees] = useState<RapportEntrepots | null>(null);
  const [chargement, setChargement] = useState(true);
  const [rafraichissement, setRafraichissement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const vivant = useRef(true);
  useEffect(() => {
    vivant.current = true;
    return () => {
      vivant.current = false;
    };
  }, []);

  const organisation = snapshot?.organization.id ?? "";

  const charger = useCallback(
    async (mode: "initial" | "rafraichir" = "initial") => {
      if (!organisation) return;
      if (mode === "rafraichir") setRafraichissement(true);

      const { debut, fin } = bornesRapport(fenetre);
      try {
        const d = await chargerRapportEntrepots({ organisation, debut, fin });
        if (!vivant.current) return;
        setDonnees(d);
        setErreur(null);
      } catch (e) {
        if (!vivant.current) return;
        setErreur(
          e instanceof ApiError ? e.message : "Le rapport n'a pas pu être chargé."
        );
      } finally {
        if (vivant.current) {
          setChargement(false);
          setRafraichissement(false);
        }
      }
    },
    [organisation, fenetre]
  );

  useEffect(() => {
    // Hors ligne on ne tente rien : le bandeau est DÉRIVÉ de `enLigne`, et
    // `enLigne` étant dans les dépendances de cet effet, le retour du réseau
    // relance la lecture de lui-même.
    if (!enLigne) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- faux positif : `charger` n'écrit rien avant son premier `await` sur ce chemin
    void charger("initial");
  }, [charger, enLigne]);

  const m = (v: number) => money.money(v, donnees?.devise || money.primaryCode);
  /** Un montant inconnu s'écrit « - », jamais zéro. */
  const mn = (v: number | null) => (v === null ? "-" : m(v));
  /**
   * Une cellule de ligne : sur la ligne « Sans entrepôt », une colonne qui n'a
   * rien hors entrepôt s'écrit « - », pas « 0 $ ».
   */
  const cel = (l: LigneEntrepot, v: number | null) =>
    l.id === ID_SANS_ENTREPOT && (v === null || v === 0) ? "-" : mn(v);
  const motifNet = donnees?.motifNet ?? null;
  const rouge = (v: number | null) => (v !== null && v < 0 ? "text-destructive" : null);

  // Les colonnes du back-office, dans son ordre. Charges et net disparaissent
  // quand le net n'est pas calculé : une colonne de tirets se lirait comme des
  // entrepôts sans charges.
  const colonnes: ColonneTableau<LigneEntrepot>[] = [
    { cle: "nom", entete: "Entrepôt", largeur: 150, valeur: (l) => l.nom,
      sousValeur: (l) => l.code || null },
    { cle: "ventes", entete: "Ventes (TTC)", largeur: 120, mesure: true, valeur: (l) => cel(l, l.ventes) },
    { cle: "brut", entete: "Bénéfice brut", largeur: 120, mesure: true,
      valeur: (l) => cel(l, l.brut), ton: (l) => rouge(l.brut) },
    ...(motifNet
      ? []
      : ([
          { cle: "charges", entete: "Charges payées", largeur: 120, mesure: true,
            valeur: (l) => cel(l, l.charges) },
          { cle: "net", entete: "Bénéfice net", largeur: 120, mesure: true,
            valeur: (l) => cel(l, l.net), ton: (l) => rouge(l.net) },
        ] as ColonneTableau<LigneEntrepot>[])),
    { cle: "caisse", entete: "Caisse (net)", largeur: 120, mesure: true,
      valeur: (l) => cel(l, l.caisseNette) },
    { cle: "stock", entete: "Valeur du stock", largeur: 130, mesure: true,
      valeur: (l) => cel(l, l.valeurStock) },
  ];

  return (
    <Screen scroll
      padded={false}
      onRefresh={() => void charger("rafraichir")}
      refreshing={rafraichissement}
    >
      <AppBar
        title="Par entrepôt"
        subtitle={
          donnees
            ? `Du ${donnees.debut} au ${donnees.fin}`
            : "Ventes, bénéfice, caisse et stock"
        }
      />

      <View className="gap-4 px-4 pb-6">
        <Segmented
          options={FENETRES}
          valeur={fenetre}
          onChange={(v) => {
            setFenetre(v as PeriodeRapport);
            setChargement(true);
          }}
        />

        {!enLigne ? (
          <Banner tone="warning" title="Ce rapport demande une connexion" />
        ) : erreur ? (
          <Banner
            tone="destructive"
            title="Le rapport n'a pas pu être chargé"
            message={erreur}
            action={{ label: "Réessayer", onPress: () => void charger("rafraichir") }}
          />
        ) : null}

        {chargement && !donnees && enLigne ? (
          <View className="items-center py-12">
            <Spinner />
          </View>
        ) : donnees ? (
          <>
            <StatStrip>
              <StatStripItem label="Ventes" value={m(donnees.total.ventes)} icon="TrendingUp" />
              <StatStripItem
                label="Bénéfice brut"
                value={mn(donnees.total.brut)}
                icon="CircleDollarSign"
                tone={(donnees.total.brut ?? 0) < 0 ? "alert" : "neutral"}
              />
              <StatStripItem
                label="Charges payées"
                value={motifNet ? "Non calculé" : mn(donnees.total.charges)}
                icon="Wallet"
                tone={!motifNet && (donnees.total.charges ?? 0) > 0 ? "warn" : "neutral"}
              />
              <StatStripItem
                label="Bénéfice net"
                value={motifNet ? "Non calculé" : mn(donnees.total.net)}
                icon="TrendingUp"
                tone={(donnees.total.net ?? 0) < 0 ? "alert" : "neutral"}
              />
              <StatStripItem
                label="Valeur du stock"
                value={m(donnees.total.valeurStock)}
                icon="Boxes"
              />
            </StatStrip>

            <Card className="overflow-hidden p-0">
              <CardHeader
                title={
                  donnees.lignes.length > 1
                    ? `${donnees.lignes.length} entrepôts`
                    : "Mon entrepôt"
                }
              />
              <Tableau
                colonnes={colonnes}
                lignes={
                  donnees.sansEntrepot
                    ? [...donnees.lignes, donnees.sansEntrepot]
                    : donnees.lignes
                }
                cle={(l) => l.id}
                messageVide="Aucun entrepôt dans votre périmètre."
              />
            </Card>
          </>
        ) : null}
      </View>
    </Screen>
  );
}
