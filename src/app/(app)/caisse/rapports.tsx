/**
 * Rapports de caisse. Miroir de `app/dashboard/cashbook/reports/page.tsx`.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ IL N'EXISTAIT NULLE PART SUR LE TERMINAL.                               │
 * │                                                                          │
 * │ Le back-office porte quatre rapports - journalier, mensuel, annuel,      │
 * │ personnalisé - et le terminal n'en avait aucun : le bouton « Rapports de │
 * │ caisse » n'existait pas sur son livre de caisse, et le rapport           │
 * │ journalier de l'onglet Rapports vient d'un AUTRE endpoint                │
 * │ (`/reports/statistics/daily_cash_report/`), avec d'autres chiffres.      │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE SOLDE D'OUVERTURE VIENT DU SERVEUR, ET NE PEUT PAS EN VENIR AUTREMENT.│
 * │                                                                          │
 * │ Il se relève sur TOUT l'historique des mouvements, que le terminal ne    │
 * │ détient pas : il n'en tire qu'une fenêtre récente. Le recalculer         │
 * │ localement donnerait deux chiffres pour le même tiroir. L'écran dit donc │
 * │ qu'il lui faut du réseau, au lieu d'afficher un tableau vide - qui se    │
 * │ lirait « rien à signaler », ce qui est faux.                             │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ AUCUNE SOMME INTER-DEVISES. Chaque tableau pose UNE COLONNE PAR DEVISE,
 * comme les documents : un tiroir contient des liasses distinctes, et une
 * colonne « Devise » qui empilait les monnaies dans un même « Montant » ne se
 * lisait plus d'un coup d'œil. Une cellule qui ne concerne pas sa devise
 * reste vide, pas à zéro.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE BILAN DE CAISSE S'AJOUTE, IL NE REMPLACE RIEN.                       │
 * │                                                                          │
 * │ Sur le mois, l'année et la période, un bouton ouvre l'Actif, le Passif   │
 * │ et la Synthèse (`features/caisse/feuille-bilan.tsx`), et « Exporter »    │
 * │ propose leurs trois documents à côté du rapport. Le journalier n'a pas   │
 * │ de bilan : il ne se tire pas sur une journée.                            │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { monthLong } from "@vente-facile/core";

import { jourISO } from "@/data/dates";
import { useMonnaie } from "@/data/devises";
import { useEnLigne } from "@/data/reseau";
import {
  chargerRapportCaisse,
  parametresFenetre,
  PORTEES_CAISSE,
  TITRES_CAISSE,
  type FenetreCaisse,
  type PorteeRapportCaisse,
  type RapportCaisse,
} from "@/data/rapports-caisse";
import { libelleTypeCaisse } from "@/data/types-caisse";
import { FeuilleBilan } from "@/features/caisse/feuille-bilan";
import {
  accentDeLigne,
  cellulesDeLaPeriode,
  COLONNES_DE_CAISSE,
  enteteDeColonne,
  lignesDesSoldes,
  porteeAvecBilan,
  texteDuMontant,
  titreDeVue,
  VUES_BILAN,
  type LigneDeSoldes,
  type MontantsParDevise,
  type PeriodePivotee,
  type VueBilan,
} from "@/features/caisse/rapport-caisse";
import { FeuilleFormat, type DocumentPropose } from "@/features/export/feuille-format";
import { telechargerDocument, type FormatExport } from "@/features/export/telecharger";
import {
  AppBar, Button, ChampDate, Chip, ChipRow, ErrorState,
  IconButton, Screen, Section, Segmented, Spinner, StatStrip, StatStripItem,
  Tableau, Text, useToast, type ColonneTableau,
} from "@/ui";

const URL_EXPORT = "/cash-movements/export-report/";

/** Le document « rapport » de l'onglet, à côté des trois vues du bilan. */
type DocumentDeCaisse = "mouvements" | VueBilan;

const DOCUMENTS_AVEC_BILAN: DocumentPropose[] = [
  { valeur: "mouvements", label: "Rapport" },
  ...VUES_BILAN.map((v) => ({ valeur: v.valeur, label: v.label })),
];

/** Les douze derniers mois et les cinq dernières années : il n'y a pas de sélecteur natif. */
function moisDeLAnnee(): { valeur: string; label: string }[] {
  return Array.from({ length: 12 }, (_, i) => ({
    valeur: String(i + 1),
    // `Intl` est PROSCRIT : Hermes n'embarque pas l'ICU complète et se replie
    // sur l'anglais SANS lever, donc jamais sur la machine du développeur.
    label: monthLong(i),
  }));
}

function anneesRecentes(combien = 5): number[] {
  const a = new Date().getFullYear();
  return Array.from({ length: combien }, (_, i) => a - i);
}

export default function RapportsCaisse() {
  const money = useMonnaie();
  const toast = useToast();
  const enLigne = useEnLigne();

  /**
   * ⚠ `useState` à initialisation PARESSEUSE, et non `new Date()` en plein
   * rendu : une horloge lue pendant le rendu est une impureté, et React peut
   * rendre deux fois - deux « aujourd'hui » différents à quelques
   * millisecondes d'écart le jour d'un changement de date. La valeur est figée
   * à l'ouverture de l'écran, ce qui est exactement ce qu'on veut d'un rapport.
   */
  const [aujourdhui] = useState(() => new Date());
  const [portee, setPortee] = useState<PorteeRapportCaisse>("daily");
  const [jour, setJour] = useState(jourISO(aujourdhui));
  const [annee, setAnnee] = useState(aujourdhui.getFullYear());
  const [mois, setMois] = useState(aujourdhui.getMonth() + 1);
  const [debut, setDebut] = useState(jourISO(new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), 1)));
  const [fin, setFin] = useState(jourISO(aujourdhui));

  const [rapport, setRapport] = useState<RapportCaisse | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [feuille, setFeuille] = useState(false);
  const [envoiExport, setEnvoiExport] = useState(false);
  const [bilanOuvert, setBilanOuvert] = useState(false);
  const [choixDocument, setChoixDocument] = useState<DocumentDeCaisse>("mouvements");

  const avecBilan = porteeAvecBilan(portee);
  /**
   * Le document que produit « Exporter ». Sur la journée, il n'y a que le
   * rapport : un choix resté sur « Actif » depuis le mois ne s'y applique pas,
   * sans qu'il faille le remettre à zéro à chaque changement d'onglet.
   */
  const documentExporte: DocumentDeCaisse = avecBilan ? choixDocument : "mouvements";

  const fenetre: FenetreCaisse = useMemo(
    () => ({ portee, jour, annee, mois, debut, fin }),
    [portee, jour, annee, mois, debut, fin]
  );

  /**
   * Ce que la fenêtre recouvre, en toutes lettres.
   *
   * Le serveur le compose aussi, pour son document ; l'écran a besoin du même
   * mot avant même d'avoir la réponse - un titre qui n'arrive qu'après la
   * requête laisse le lecteur devant une page qui ne dit pas ce qu'elle
   * charge.
   */
  const libelle = useMemo(() => {
    switch (portee) {
      case "daily":
        return `Journée du ${jour}`;
      case "monthly":
        return `${monthLong(mois - 1)} ${annee}`;
      case "annual":
        return `Année ${annee}`;
      default:
        return `Du ${debut} au ${fin}`;
    }
  }, [portee, jour, annee, mois, debut, fin]);

  const charger = useCallback(async () => {
    setChargement(true);
    setErreur(null);
    try {
      setRapport(await chargerRapportCaisse(fenetre, libelle, money.primaryCode));
    } catch (e) {
      setErreur(
        enLigne
          ? e instanceof Error
            ? e.message
            : "Le rapport n'a pas pu être chargé."
          : "hors-ligne"
      );
      setRapport(null);
    } finally {
      setChargement(false);
    }
  }, [fenetre, libelle, enLigne, money.primaryCode]);

  useEffect(() => {
    void charger();
  }, [charger]);

  const exporter = async (format: FormatExport) => {
    setFeuille(false);
    setEnvoiExport(true);
    try {
      await telechargerDocument(
        URL_EXPORT,
        // `scope` NOMME le rapport, les autres paramètres le DÉLIMITENT.
        // La même construction que la lecture : le fichier ne peut donc pas
        // couvrir un autre périmètre que l'écran qui l'a déclenché. Une vue
        // du bilan sort ici dans l'ordre alphabétique ; la feuille du bilan,
        // elle, transmet le tri affiché.
        {
          scope: portee,
          ...parametresFenetre(fenetre),
          vue: documentExporte === "mouvements" ? undefined : documentExporte,
        },
        format,
        // La PÉRIODE nomme le fichier, jamais la date du jour : deux tirages
        // de deux mois s'écraseraient sinon sous un seul nom.
        `${documentExporte === "mouvements" ? TITRES_CAISSE[portee] : titreDeVue(documentExporte)} ${libelle}`
      );
    } catch (e) {
      toast.erreur(e instanceof Error ? e.message : "L'export n'a pas pu être produit.");
    } finally {
      setEnvoiExport(false);
    }
  };

  const raisonExport = !enLigne
    ? "L'export est fabriqué par le serveur : il demande une connexion."
    : envoiExport
      ? "Export en cours…"
      : undefined;

  return (
    <Screen scroll padded={false}>
      <AppBar
        title="Rapports de caisse"
        subtitle={libelle}
        right={
          <IconButton
            name="Download"
            label="Exporter le rapport"
            texte="Exporter"
            variant="ghost"
            onPress={() => setFeuille(true)}
            disabled={Boolean(raisonExport) || !rapport}
          />
        }
      />

      <View className="gap-4 p-4">
        <Segmented
          options={PORTEES_CAISSE.map((p) => ({ valeur: p.valeur, label: p.label }))}
          valeur={portee}
          onChange={(v) => setPortee(v as PorteeRapportCaisse)}
        />

        <SelecteurFenetre
          demain={jourISO(new Date(aujourdhui.getTime() + 86_400_000))}
          portee={portee}
          jour={jour}
          onJour={setJour}
          annee={annee}
          onAnnee={setAnnee}
          mois={mois}
          onMois={setMois}
          debut={debut}
          onDebut={setDebut}
          fin={fin}
          onFin={setFin}
        />

        {avecBilan ? (
          <View className="items-start">
            <Button
              variant="outline"
              leftIcon="Calculator"
              onPress={() => setBilanOuvert(true)}
              // Le bilan est calculé par le serveur, comme le rapport.
              disabled={!enLigne}
            >
              Bilan de caisse
            </Button>
          </View>
        ) : null}

        {chargement && !rapport ? (
          <View className="items-center py-12">
            <Spinner />
          </View>
        ) : erreur ? (
          <ErrorState
            title={erreur === "hors-ligne" ? "Rapport indisponible hors ligne" : "Rapport indisponible"}
            message={
              erreur === "hors-ligne"
                ? "Le solde d'ouverture se relève sur tout l'historique de la caisse, que ce terminal ne détient pas. Le comptoir, lui, continue de fonctionner sans réseau."
                : erreur
            }
            onRetry={() => void charger()}
          />
        ) : rapport ? (
          <CorpsRapport rapport={rapport} money={money} portee={portee} />
        ) : null}
      </View>

      <FeuilleFormat
        ouvert={feuille}
        onFermer={() => setFeuille(false)}
        onChoisir={(f) => void exporter(f)}
        // Avec plusieurs documents, le titre ne nomme pas le rapport : la
        // feuille dirait « Rapport annuel de caisse » au-dessus d'« Actif ».
        titre={avecBilan ? "Exporter" : TITRES_CAISSE[portee]}
        envoi={envoiExport}
        documents={avecBilan ? DOCUMENTS_AVEC_BILAN : undefined}
        document={documentExporte}
        onDocument={(v) => setChoixDocument(v as DocumentDeCaisse)}
      />

      {bilanOuvert && avecBilan ? (
        <FeuilleBilan
          fenetre={fenetre}
          libelle={libelle}
          onFermer={() => setBilanOuvert(false)}
        />
      ) : null}
    </Screen>
  );
}

function SelecteurFenetre({
  demain,
  portee,
  jour,
  onJour,
  annee,
  onAnnee,
  mois,
  onMois,
  debut,
  onDebut,
  fin,
  onFin,
}: {
  /** Figé à l'ouverture de l'écran : voir `aujourdhui` plus haut. */
  demain: string;
  portee: PorteeRapportCaisse;
  jour: string;
  onJour: (v: string) => void;
  annee: number;
  onAnnee: (v: number) => void;
  mois: number;
  onMois: (v: number) => void;
  debut: string;
  onDebut: (v: string) => void;
  fin: string;
  onFin: (v: string) => void;
}) {
  // ⚠ Une date se CHOISIT, elle ne se tape pas : dix caractères dont deux
  // tirets sur un clavier de téléphone, pour une valeur que l'appareil connaît
  // déjà - et « 2026-09-32 » a la bonne FORME, donc passe le contrôle et n'est
  // refusée que par le serveur.

  if (portee === "daily") {
    return (
      <View>
        <Text variant="label" className="mb-1.5">
          Date du rapport
        </Text>
        <ChampDate
          valeur={jour}
          onChange={onJour}
          // Un rapport de caisse ne se tire pas pour demain : le tiroir n'a
          // pas encore bougé.
          maximum={demain}
          accessibilityLabel="Date du rapport"
        />
      </View>
    );
  }

  if (portee === "custom") {
    return (
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Text variant="label" className="mb-1.5">
            Du
          </Text>
          <ChampDate valeur={debut} onChange={onDebut} maximum={fin} accessibilityLabel="Date de début" />
        </View>
        <View className="flex-1">
          <Text variant="label" className="mb-1.5">
            Au
          </Text>
          <ChampDate valeur={fin} onChange={onFin} minimum={debut} maximum={demain} accessibilityLabel="Date de fin" />
        </View>
      </View>
    );
  }

  return (
    <View className="gap-3">
      {portee === "monthly" ? (
        <View>
          <Text variant="label" className="mb-1.5">
            Mois
          </Text>
          <ChipRow>
            {moisDeLAnnee().map((m) => (
              <Chip
                key={m.valeur}
                label={m.label}
                actif={mois === Number(m.valeur)}
                onPress={() => onMois(Number(m.valeur))}
              />
            ))}
          </ChipRow>
        </View>
      ) : null}
      <View>
        <Text variant="label" className="mb-1.5">
          Année
        </Text>
        <ChipRow>
          {anneesRecentes().map((a) => (
            <Chip key={a} label={String(a)} actif={annee === a} onPress={() => onAnnee(a)} />
          ))}
        </ChipRow>
      </View>
    </View>
  );
}

function CorpsRapport({
  rapport,
  money,
  portee,
}: {
  rapport: RapportCaisse;
  money: ReturnType<typeof useMonnaie>;
  portee: PorteeRapportCaisse;
}) {
  const r = rapport;
  const m = (montant: number, devise: string) => money.money(montant, devise);

  /**
   * Le cadran porte les QUATRE relevés du back-office, ventilés par devise.
   *
   * ⚠ Une seule devise se rend comme un total simple ; plusieurs se rendent
   * l'une sous l'autre. Les additionner donnerait un nombre qui ne correspond
   * à aucune liasse - et c'est un rapport de CAISSE, donc de billets.
   */
  const cellule = (
    label: string,
    icon: Parameters<typeof StatStripItem>[0]["icon"],
    pick: (l: (typeof r.parDevise)[number]) => number
  ) => (
    <StatStripItem label={label} icon={icon}>
      {r.parDevise.length === 0 ? (
        <Text variant="h4" numeric>
          {m(0, money.primaryCode)}
        </Text>
      ) : (
        <View className="gap-0.5">
          {r.parDevise.map((l) => (
            <Text key={l.devise} variant="h4" numeric>
              {m(pick(l), l.devise)}
            </Text>
          ))}
        </View>
      )}
    </StatStripItem>
  );

  /** Le montant d'une cellule, sans symbole : l'en-tête porte déjà la devise. */
  const formater = (montant: string, devise: string) => money.amountOnly(montant, devise);
  const TON = { entree: "text-success", sortie: "text-destructive" } as const;

  /**
   * Les colonnes d'argent : « Entrées », « Sorties » et « Solde » POUR CHAQUE
   * DEVISE, comme les documents. Une entrée en vert, une sortie en rouge, un
   * solde neutre.
   */
  const colonnesDArgent = <T,>(cellules: (l: T) => MontantsParDevise): ColonneTableau<T>[] =>
    r.devises.flatMap((devise) =>
      COLONNES_DE_CAISSE.map((c) => ({
        cle: `${c.cle}:${devise}`,
        entete: enteteDeColonne(c.intitule, devise),
        // 120 points : un montant en francs à sept chiffres, sans repli.
        largeur: 120,
        mesure: true,
        valeur: (l: T) => texteDuMontant(cellules(l)[devise]?.[c.cle]?.toString(), devise, formater),
        ton: (l: T) => (c.ton && cellules(l)[devise]?.[c.cle] ? TON[c.ton] : null),
      }))
    );

  /** Les soldes : un relevé par ligne, une colonne par devise. */
  const colonnesSoldes: ColonneTableau<LigneDeSoldes>[] = [
    { cle: "releve", entete: "Relevé", largeur: 150, valeur: (l) => l.libelle },
    ...r.devises.map<ColonneTableau<LigneDeSoldes>>((devise) => ({
      cle: `devise:${devise}`,
      entete: devise,
      largeur: 130,
      mesure: true,
      valeur: (l) => texteDuMontant(l.montants[devise]?.toString(), devise, formater),
    })),
  ];

  const colonnesPeriode: ColonneTableau<PeriodePivotee>[] = [
    { cle: "periode", entete: r.libellePeriode, largeur: 110, valeur: (l) => l.label },
    ...colonnesDArgent<PeriodePivotee>(cellulesDeLaPeriode),
  ];

  const colonnesMouvement: ColonneTableau<(typeof r.mouvements)[number]>[] = [
    {
      cle: "heure",
      entete: "Heure",
      // 80 points, et non 62 : « 02:58:22 » se coupait en deux lignes, et des
      // hauteurs de rangée inégales rendent un journal illisible.
      largeur: 80,
      valeur: (l) => l.date.slice(11, 19) || "-",
    },
    { cle: "ref", entete: "Référence", largeur: 150, valeur: (l) => l.reference },
    { cle: "type", entete: "Type", largeur: 160, valeur: (l) => libelleTypeCaisse(l.type) },
    { cle: "desc", entete: "Description", largeur: 200, valeur: (l) => l.description || "-" },
    // Le solde de chaque colonne est le solde COURANT du serveur, sur la
    // journée entière : voir `data/rapports-caisse.ts`.
    ...colonnesDArgent<(typeof r.mouvements)[number]>((l) => l.cellules),
  ];

  return (
    <View className="gap-4">
      <StatStrip>
        {cellule("Ouverture", "Wallet", (l) => l.ouverture)}
        {cellule("Entrées", "TrendingUp", (l) => l.entrees)}
        {cellule("Sorties", "TrendingDown", (l) => l.sorties)}
        {cellule("Clôture", "ArrowLeftRight", (l) => l.cloture)}
      </StatStrip>

      <Section title="Soldes par devise">
        <Tableau
          colonnes={colonnesSoldes}
          lignes={lignesDesSoldes(r.soldes)}
          cle={(l) => l.cle}
          accent={(l) => accentDeLigne(l.style)}
        />
      </Section>

      {/* Le journalier n'a pas de découpage temporel : il EST une journée. */}
      {portee !== "daily" ? (
        <Section title={`Détail par ${r.libellePeriode === "Mois" ? "mois" : "jour"}`}>
          <Tableau
            colonnes={colonnesPeriode}
            lignes={r.periodes}
            cle={(l) => l.key}
            messageVide="Aucun mouvement sur cette période."
          />
        </Section>
      ) : null}

      {portee === "daily" ? (
        <Section title={`Mouvements (${r.nombreMouvements})`}>
          <Tableau
            colonnes={colonnesMouvement}
            lignes={r.mouvements}
            cle={(l) => l.id}
            messageVide="Aucun mouvement ce jour-là."
          />
          {/* Le serveur pagine sa liste de mouvements : le DIRE plutôt que de
              tronquer en silence, et renvoyer vers le document, qui porte la
              journée ENTIÈRE. */}
          {r.nombreMouvements > r.mouvements.length ? (
            <View className="px-4 py-3">
              <Text variant="caption">
                {`${r.mouvements.length} des ${r.nombreMouvements} mouvements du jour. Le document exporté les porte tous.`}
              </Text>
            </View>
          ) : null}
        </Section>
      ) : null}
    </View>
  );
}
