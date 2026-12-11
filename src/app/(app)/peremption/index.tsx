/**
 * Péremptions. Miroir de `app/dashboard/stock/peremptions/page.tsx`.
 *
 * Quatre onglets (périmés, bientôt, sans date, tous les lots) et trois gestes,
 * tous au journal donc HORS LIGNE : retirer un lot, renseigner les dates d'une
 * marchandise qui n'en a pas, corriger un lot.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE STOCK NE BOUGE JAMAIS TOUT SEUL (décision du 2026-12-09).            │
 * │                                                                          │
 * │ Un lot périmé reste en rayon tant que personne ne le retire : il ne se   │
 * │ vend plus, mais le sortir est un geste du marchand, ici.                 │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ Un geste en file ne réécrit pas le lot (seul le tirage écrit les tables
 * tirées) : la ligne dit « Attend son envoi » et ferme ses gestes, sans quoi
 * un second retrait du même lot partirait en quarantaine.
 */
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  dateFrDuJour,
  joursRestants,
  verifierDatation,
  type EtatPeremption,
} from "@vente-facile/core";

import { pluriel } from "@/data/accord";
import { jourISO } from "@/data/dates";
import { libelleEnvoi } from "@/data/envoi";
import { useLecture } from "@/data/live";
import { lireNombre } from "@/data/nombres";
import {
  compteursPeremption,
  listeLots,
  partsSansDate,
  type LotLocal,
  type OngletPeremption,
  type PartSansDateLocale,
} from "@/data/peremption";
import { etiquetteDuLot } from "@/data/peremption-regles";
import { clePart, corrigerLot, daterMarchandise, gestesEnFile, retirerLot } from "@/features/stock/actes-lots";
import { usePerimetreParDefaut } from "@/features/perimetre/use-perimetre";
import { useEntrepotsDuMembre } from "@/features/perimetre/use-entrepots";
import { useSession } from "@/session/provider";
import {
  AppBar,
  Badge,
  Button,
  ChampDate,
  DataList,
  DataRow,
  FormField,
  IconButton,
  Input,
  Screen,
  SearchInput,
  Segmented,
  Sheet,
  Text,
  useToast,
  type BadgeTone,
} from "@/ui";

const PAGE = 50;
const TABLES = [
  "stock_batches",
  "stocks",
  "products",
  "warehouses",
  "units",
  "organization_settings",
  "outbox_operations",
];

const TON: Record<EtatPeremption, BadgeTone> = {
  perime: "destructive",
  bientot: "warning",
  ok: "success",
  sans_date: "neutral",
};

type Geste =
  | { type: "retrait"; lot: LotLocal }
  | { type: "correction"; lot: LotLocal }
  | { type: "datation"; part: PartSansDateLocale };

export default function Peremptions() {
  const { lot: lotParam } = useLocalSearchParams<{ lot?: string }>();
  const toast = useToast();
  const { can } = useSession();
  const perimetre = usePerimetreParDefaut(false);
  const { actionnables } = useEntrepotsDuMembre();
  const agitIci = (entrepotId: string) => actionnables.some((e) => e.id === entrepotId);

  const [lotId, setLotId] = useState<string | null>(typeof lotParam === "string" ? lotParam : null);
  const [onglet, setOnglet] = useState<OngletPeremption>(lotId ? "tous" : "perime");
  const [recherche, setRecherche] = useState("");
  const [pages, setPages] = useState(1);
  const [geste, setGeste] = useState<Geste | null>(null);

  // La portée par une clé de chaînes : un tableau neuf à chaque rendu
  // relancerait la lecture sans fin.
  // ⚠ `null` (aucune borne) et `[]` (aucun entrepôt, donc rien) sont opposés :
  // la clé les distingue.
  const cleEntrepots = perimetre.entrepots == null ? null : perimetre.entrepots.join(",");
  const portee = useMemo(
    () => ({
      entrepot: perimetre.entrepot,
      entrepots: cleEntrepots === null ? null : cleEntrepots ? cleEntrepots.split(",") : [],
    }),
    [perimetre.entrepot, cleEntrepots]
  );
  const charger = useCallback(async () => {
    const [compteurs, gestes] = await Promise.all([
      compteursPeremption({ ...portee, recherche }),
      gestesEnFile(),
    ]);
    if (onglet === "sans_date") {
      const parts = await partsSansDate({ ...portee, recherche, limite: pages * PAGE });
      return { compteurs, gestes, lots: null, parts };
    }
    const lots = await listeLots({
      ...portee,
      onglet,
      recherche,
      lotId: lotId ?? undefined,
      limite: pages * PAGE,
    });
    return { compteurs, gestes, lots, parts: null };
  }, [onglet, recherche, pages, lotId, portee]);
  const { donnees, chargement } = useLecture(charger, {
    tables: TABLES,
    deps: [charger],
  });

  const compteurs = donnees?.compteurs;
  const changerOnglet = (o: OngletPeremption) => {
    setOnglet(o);
    setPages(1);
    setLotId(null);
  };

  const options = [
    { valeur: "perime", label: libelleOnglet("Périmés", compteurs?.perime) },
    { valeur: "bientot", label: libelleOnglet("Bientôt", compteurs?.bientot) },
    { valeur: "sans_date", label: libelleOnglet("Sans date", compteurs?.sansDate) },
    { valeur: "tous", label: "Tous" },
  ];

  const aujourdhui = jourISO(new Date());

  const rangeeLot = (lot: LotLocal) => {
    const envoi = donnees?.gestes.lots.get(lot.id);
    const libelle = libelleEnvoi(envoi);
    const reste = lot.peremption ? joursRestants(lot.peremption, aujourdhui) : null;
    const ouvert =
      !envoi && lot.entrepotActif && agitIci(lot.entrepotId) &&
      (can("stock_movements.create") || can("stock.adjust"));
    return (
      <DataRow
        principal={lot.produit}
        secondaire={`${lot.entrepot} · ${lot.numero}`}
        valeur={
          <Text variant="caption" numeric className="font-sans-semibold text-foreground">
            {lot.quantiteAffichee}
          </Text>
        }
        sousValeur={lot.peremption ? dateFrDuJour(lot.peremption) : null}
        badge={
          libelle ? (
            <Badge tone={libelle.ton}>{libelle.court}</Badge>
          ) : (
            <Badge tone={TON[lot.etat]}>
              {etiquetteDuLot(reste)}
            </Badge>
          )
        }
        chevron={ouvert}
        onPress={
          ouvert
            ? () =>
                setGeste(
                  can("stock_movements.create")
                    ? { type: "retrait", lot }
                    : { type: "correction", lot }
                )
            : undefined
        }
      />
    );
  };

  const rangeePart = (part: PartSansDateLocale) => {
    const envoi = donnees?.gestes.parts.get(clePart(part));
    const libelle = libelleEnvoi(envoi);
    const ouvert =
      !envoi && part.entrepotActif && agitIci(part.entrepotId) && can("stock_movements.create");
    return (
      <DataRow
        principal={part.produit}
        secondaire={part.entrepot}
        valeur={
          <Text variant="caption" numeric className="font-sans-semibold text-foreground">
            {part.sansDateAffichee}
          </Text>
        }
        sousValeur={`sur ${part.stockAffiche}`}
        badge={libelle ? <Badge tone={libelle.ton}>{libelle.court}</Badge> : <Badge tone="neutral">Sans date</Badge>}
        chevron={ouvert}
        onPress={ouvert ? () => setGeste({ type: "datation", part }) : undefined}
      />
    );
  };

  const total = onglet === "sans_date" ? donnees?.parts?.length ?? 0 : donnees?.lots?.total ?? 0;

  return (
    <Screen padded={false}>
      <AppBar
        title="Péremptions"
        subtitle={donnees ? pluriel(total, "élément", "éléments") : undefined}
      />
      {onglet === "sans_date" ? (
        <DataList
          donnees={donnees?.parts ?? []}
          cle={(p) => clePart(p)}
          rendu={rangeePart}
          chargement={chargement && !donnees}
          onFin={
            donnees?.parts && donnees.parts.length >= pages * PAGE ? () => setPages((p) => p + 1) : undefined
          }
          enTete={
            <EnTete
              options={options}
              onglet={onglet}
              onOnglet={changerOnglet}
              recherche={recherche}
              onRecherche={(v) => {
                setRecherche(v);
                setPages(1);
              }}
            />
          }
          vide={{ icon: "CalendarCheck", titre: "Toute la marchandise périssable porte une date" }}
        />
      ) : (
        <DataList
          donnees={donnees?.lots?.elements ?? []}
          cle={(l) => l.id}
          rendu={rangeeLot}
          chargement={chargement && !donnees}
          onFin={
            donnees?.lots && donnees.lots.elements.length < donnees.lots.total
              ? () => setPages((p) => p + 1)
              : undefined
          }
          enTete={
            <EnTete
              options={options}
              onglet={onglet}
              onOnglet={changerOnglet}
              recherche={recherche}
              onRecherche={(v) => {
                setRecherche(v);
                setPages(1);
              }}
              lotFiltre={lotId !== null}
              onToutVoir={() => setLotId(null)}
            />
          }
          vide={videDesLots(onglet, recherche, () => setRecherche(""))}
        />
      )}
      {geste ? (
        <FeuilleGeste
          geste={geste}
          peutRetirer={can("stock_movements.create")}
          peutCorriger={can("stock.adjust")}
          onChanger={setGeste}
          onFermer={() => setGeste(null)}
          onFait={(message) => {
            setGeste(null);
            toast.succes(message);
          }}
          onErreur={(message) => toast.erreur(message)}
        />
      ) : null}
    </Screen>
  );
}

/**
 * La pastille d'un lot, COURTE : une phrase entière (« périmé depuis 105
 * jours ») y tronquait le nom de l'article, qui est ce qu'on cherche. La date
 * est sous la quantité.
 */
function libelleOnglet(nom: string, n: number | undefined): string {
  return n && n > 0 ? `${nom} (${n})` : nom;
}

function EnTete({
  options,
  onglet,
  onOnglet,
  recherche,
  onRecherche,
  lotFiltre = false,
  onToutVoir,
}: {
  options: { valeur: string; label: string }[];
  onglet: OngletPeremption;
  onOnglet: (o: OngletPeremption) => void;
  recherche: string;
  onRecherche: (v: string) => void;
  lotFiltre?: boolean;
  onToutVoir?: () => void;
}) {
  return (
    <View className="gap-3 px-4 pb-3 pt-2">
      <Segmented options={options} valeur={onglet} onChange={(v) => onOnglet(v as OngletPeremption)} />
      <SearchInput valeur={recherche} onChange={onRecherche} placeholder="Article, code ou numéro de lot..." />
      {lotFiltre && onToutVoir ? (
        <Button size="sm" variant="outline" leftIcon="X" onPress={onToutVoir}>
          Voir tous les lots
        </Button>
      ) : null}
    </View>
  );
}

type EtatVide = Parameters<typeof DataList>[0]["vide"];

function videDesLots(onglet: OngletPeremption, recherche: string, effacer: () => void): EtatVide {
  if (recherche.trim()) {
    return { icon: "Search", titre: "Aucun résultat", action: { label: "Effacer la recherche", onPress: effacer } };
  }
  if (onglet === "perime") return { icon: "CalendarCheck", titre: "Aucun lot périmé en rayon" };
  if (onglet === "bientot") return { icon: "CalendarCheck", titre: "Aucun lot n'approche de sa date" };
  return { icon: "Package", titre: "Aucun lot" };
}

// =============================================================================
// Les gestes, dans UNE feuille : on n'empile jamais deux `Modal`.
// =============================================================================

function FeuilleGeste({
  geste,
  peutRetirer,
  peutCorriger,
  onChanger,
  onFermer,
  onFait,
  onErreur,
}: {
  geste: Geste;
  peutRetirer: boolean;
  peutCorriger: boolean;
  onChanger: (g: Geste) => void;
  onFermer: () => void;
  onFait: (message: string) => void;
  onErreur: (message: string) => void;
}) {
  if (geste.type === "datation") {
    return <FeuilleDatation part={geste.part} onFermer={onFermer} onFait={onFait} onErreur={onErreur} />;
  }
  const lot = geste.lot;
  const bascule =
    peutRetirer && peutCorriger ? (
      <Segmented
        options={[
          { valeur: "retrait", label: "Retirer" },
          { valeur: "correction", label: "Corriger" },
        ]}
        valeur={geste.type}
        onChange={(v) => onChanger({ type: v as "retrait" | "correction", lot })}
      />
    ) : null;
  return geste.type === "retrait" ? (
    <FeuilleRetrait lot={lot} bascule={bascule} onFermer={onFermer} onFait={onFait} onErreur={onErreur} />
  ) : (
    <FeuilleCorrection lot={lot} bascule={bascule} onFermer={onFermer} onFait={onFait} onErreur={onErreur} />
  );
}

function phraseDuMotif(motif: string): string {
  return motif === "negatif" ? "Une quantité ne peut pas être négative." : "Cette quantité ne se lit pas.";
}

function FeuilleRetrait({
  lot,
  bascule,
  onFermer,
  onFait,
  onErreur,
}: {
  lot: LotLocal;
  bascule: React.ReactNode;
  onFermer: () => void;
  onFait: (message: string) => void;
  onErreur: (message: string) => void;
}) {
  const [saisie, setSaisie] = useState(String(lot.quantite));
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const lu = lireNombre(saisie);
  const quantite = lu.ok ? lu.valeur ?? 0 : 0;
  const erreur = !lu.ok
    ? phraseDuMotif(lu.motif)
    : quantite <= 0
      ? "Indiquez une quantité."
      : quantite > lot.quantite + 0.0005
        ? `Ce lot n'en contient que ${lot.quantiteAffichee}.`
        : null;

  const valider = async () => {
    if (erreur) return;
    setEnvoi(true);
    try {
      await retirerLot(lot, quantite, note);
      onFait(`Retrait du lot ${lot.numero} mis en file.`);
    } catch (e) {
      onErreur(e instanceof Error ? e.message : "Le retrait n'a pas pu être enregistré.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Sheet
      ouvert
      onFermer={onFermer}
      titre={`Lot ${lot.numero}`}
      pied={
        <Button fullWidth variant="destructive" loading={envoi} disabled={Boolean(erreur)} onPress={() => void valider()}>
          Retirer du stock
        </Button>
      }
    >
      <View className="gap-3">
        <Text variant="caption" className="text-muted-foreground">
          {lot.produit} · {lot.entrepot}
          {lot.peremption ? ` · ${dateFrDuJour(lot.peremption)}` : ""}
        </Text>
        {bascule}
        <FormField label="Quantité retirée" error={erreur ?? undefined} required>
          <Input value={saisie} onChangeText={setSaisie} keyboardType="decimal-pad" invalid={Boolean(erreur)} />
        </FormField>
        <FormField label="Note">
          <Input value={note} onChangeText={setNote} placeholder="Détruit, rendu au fournisseur..." />
        </FormField>
      </View>
    </Sheet>
  );
}

function FeuilleCorrection({
  lot,
  bascule,
  onFermer,
  onFait,
  onErreur,
}: {
  lot: LotLocal;
  bascule: React.ReactNode;
  onFermer: () => void;
  onFait: (message: string) => void;
  onErreur: (message: string) => void;
}) {
  const [date, setDate] = useState(lot.peremption ?? "");
  const [numero, setNumero] = useState(lot.numero);
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const dateChange = date !== (lot.peremption ?? "");
  const numeroChange = numero.trim() !== "" && numero.trim() !== lot.numero;
  const rien = !dateChange && !numeroChange;

  const valider = async () => {
    if (rien) return;
    setEnvoi(true);
    try {
      await corrigerLot(lot.id, {
        ...(dateChange ? { peremption: date || null } : {}),
        ...(numeroChange ? { numero } : {}),
        motif,
      });
      onFait(`Correction du lot ${lot.numero} mise en file.`);
    } catch (e) {
      onErreur(e instanceof Error ? e.message : "La correction n'a pas pu être enregistrée.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Sheet
      ouvert
      onFermer={onFermer}
      titre={`Lot ${lot.numero}`}
      pied={
        <Button fullWidth loading={envoi} disabled={rien} onPress={() => void valider()}>
          Enregistrer la correction
        </Button>
      }
    >
      <View className="gap-3">
        <Text variant="caption" className="text-muted-foreground">
          {lot.produit} · {lot.entrepot}
        </Text>
        {bascule}
        <FormField label="Date de péremption">
          <ChampDate valeur={date} onChange={setDate} accessibilityLabel="Date de péremption" />
        </FormField>
        <FormField label="Numéro de lot">
          <Input value={numero} onChangeText={setNumero} autoCapitalize="characters" />
        </FormField>
        <FormField label="Motif">
          <Input value={motif} onChangeText={setMotif} placeholder="Faute de frappe à la réception..." />
        </FormField>
      </View>
    </Sheet>
  );
}

interface LigneSaisie {
  cle: number;
  date: string;
  quantite: string;
  numero: string;
}

function FeuilleDatation({
  part,
  onFermer,
  onFait,
  onErreur,
}: {
  part: PartSansDateLocale;
  onFermer: () => void;
  onFait: (message: string) => void;
  onErreur: (message: string) => void;
}) {
  const [lignes, setLignes] = useState<LigneSaisie[]>([
    { cle: 1, date: "", quantite: String(part.sansDate), numero: "" },
  ]);
  const [envoi, setEnvoi] = useState(false);

  const lues = lignes.map((l) => {
    const lu = lireNombre(l.quantite);
    return { ...l, motif: lu.ok ? null : lu.motif, valeur: lu.ok ? lu.valeur ?? 0 : 0 };
  });
  const fautive = lues.find((l) => l.motif !== null);
  const erreur = fautive?.motif
    ? phraseDuMotif(fautive.motif)
    : verifierDatation(
        lues.map((l) => ({ peremption: l.date || null, quantite: l.valeur })),
        part.sansDate
      );

  const changer = (cle: number, champ: keyof Omit<LigneSaisie, "cle">, valeur: string) =>
    setLignes((avant) => avant.map((l) => (l.cle === cle ? { ...l, [champ]: valeur } : l)));

  const valider = async () => {
    if (erreur) return;
    setEnvoi(true);
    try {
      await daterMarchandise(
        part,
        lues.map((l) => ({ peremption: l.date, quantite: l.valeur, numero: l.numero }))
      );
      onFait(`Dates de ${part.produit} mises en file.`);
    } catch (e) {
      onErreur(e instanceof Error ? e.message : "Les dates n'ont pas pu être enregistrées.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Sheet
      ouvert
      onFermer={onFermer}
      titre="Renseigner les dates"
      pied={
        <Button fullWidth loading={envoi} disabled={Boolean(erreur)} onPress={() => void valider()}>
          Enregistrer les dates
        </Button>
      }
    >
      <View className="gap-3">
        <Text variant="caption" className="text-muted-foreground">
          {part.produit} · {part.entrepot} · {part.sansDateAffichee} sans date
        </Text>
        {lignes.map((l) => (
          <View key={l.cle} className="gap-2 rounded-lg border border-border p-3">
            <View className="flex-row items-center justify-between">
              <Text variant="label">Péremption</Text>
              {lignes.length > 1 ? (
                <IconButton
                  name="Trash2"
                  label="Retirer cette ligne"
                  onPress={() => setLignes((avant) => avant.filter((x) => x.cle !== l.cle))}
                />
              ) : null}
            </View>
            <ChampDate valeur={l.date} onChange={(v) => changer(l.cle, "date", v)} accessibilityLabel="Date de péremption" />
            <FormField label="Quantité">
              <Input
                value={l.quantite}
                onChangeText={(v) => changer(l.cle, "quantite", v)}
                keyboardType="decimal-pad"
              />
            </FormField>
            <FormField label="N° de lot">
              <Input
                value={l.numero}
                onChangeText={(v) => changer(l.cle, "numero", v)}
                placeholder="Facultatif"
                autoCapitalize="characters"
              />
            </FormField>
          </View>
        ))}
        <Button
          size="sm"
          variant="outline"
          leftIcon="Plus"
          onPress={() =>
            setLignes((avant) => [
              ...avant,
              { cle: Math.max(...avant.map((x) => x.cle)) + 1, date: "", quantite: "", numero: "" },
            ])
          }
        >
          Une autre date
        </Button>
        {erreur ? (
          <Text variant="caption" className="text-destructive">
            {erreur}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}
