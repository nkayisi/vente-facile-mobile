/**
 * Les transitions du panier.
 *
 * Un défaut ici ne plante pas : il fabrique un panier faux, qu'on découvre au
 * moment d'encaisser, ou pire, sur le ticket du client.
 */
import {
  avertissementDeStock,
  motifDeRefus,
  motifsEncaissement,
  PANIER_VIDE,
  reducteurPanier,
  verrousDuPanier,
  type EtatPanier,
} from "./etat-panier";
import type { ArticlePos } from "./catalogue";

const casier = {
  id: "p1",
  name: "Primus 65cl",
  sku: null, barcode: null, image: null, categoryId: null, categoryName: null,
  selling_price: "5000",
  wholesale_price: "50000",
  is_taxable: false,
  tax_rate: "0",
  selling_mode: "wholesale_and_retail",
  units_per_package: 12,
  unit_name: "bouteille",
  packaging_unit_name: "casier",
  allow_auto_unpacking: true,
  track_inventory: true,
  stock_quantity: 60,
  stock_packages: 4,
  stock_loose: 12,
  reserved_quantity: 0,
  verrou_inventaire: null,
  ailleurs: null,
} satisfies ArticlePos;

const detail = {
  ...casier,
  id: "p2",
  name: "Savon",
  selling_mode: "retail_only",
  units_per_package: null,
  packaging_unit_name: null,
  wholesale_price: null,
  stock_quantity: 10,
  stock_packages: null,
  stock_loose: 10,
} satisfies ArticlePos;

const ajouter = (etat: EtatPanier, article: ArticlePos, packages: number, loose: number) =>
  reducteurPanier(etat, {
    type: "ajouter",
    article,
    saisie: { packages, loose },
    prix: Number(article.selling_price),
  });

describe("Panier", () => {
  it("garde les deux compteurs séparés au lieu de leur somme", () => {
    const etat = ajouter(PANIER_VIDE, casier, 2, 3);
    expect(etat.lignes).toHaveLength(1);
    expect(etat.lignes[0].packageQuantity).toBe(2);
    expect(etat.lignes[0].quantity).toBe(27);
  });

  it("additionne chaque canal séparément en fusionnant deux ajouts", () => {
    // 2 casiers + 3 bouteilles, puis 1 casier + 2 bouteilles.
    // Attendu : 3 casiers + 5 bouteilles, PAS « 41 » redécoupé en 3 casiers + 5,
    // ce qui donnerait ici le même chiffre par hasard mais divergerait dès que
    // le vrac dépasse un contenant.
    let etat = ajouter(PANIER_VIDE, casier, 2, 3);
    etat = ajouter(etat, casier, 1, 2);
    expect(etat.lignes).toHaveLength(1);
    expect(etat.lignes[0].packageQuantity).toBe(3);
    expect(etat.lignes[0].quantity).toBe(41);
  });

  it("ne redécoupe pas un vrac qui dépasse un contenant", () => {
    // 0 casier + 20 bouteilles : le rayon a bien 20 unités isolées, pas
    // « 1 casier + 8 bouteilles ». Un contenant entamé ne se rescelle pas.
    const etat = ajouter(PANIER_VIDE, casier, 0, 20);
    expect(etat.lignes[0].packageQuantity).toBe(0);
    expect(etat.lignes[0].quantity).toBe(20);
  });

  it("ACCEPTE un ajout au-delà du stock, et ferme l'encaissement", () => {
    // Le refus a changé de place : on compose, on chiffre, on sort une
    // proforma. Ce qui ne doit jamais arriver, c'est qu'un TICKET DE VENTE
    // sorte pour une vente que le serveur refusera.
    const plein = ajouter(PANIER_VIDE, casier, 4, 12); // tout le rayon
    const apres = ajouter(plein, casier, 0, 1);
    expect(apres).not.toBe(plein);
    expect(apres.lignes[0].quantity).toBe(61);
    expect(motifsEncaissement(apres.lignes)).toHaveLength(1);
    expect(motifsEncaissement(apres.lignes)[0]).toContain("Stock insuffisant");
  });

  it("ACCEPTE le gros quand les contenants manquent, et ferme l'encaissement", () => {
    // 4 casiers scellés seulement, mais 60 unités au total. Le serveur
    // refuserait : le panier se compose quand même, il ne s'encaisse pas.
    const etat = ajouter(PANIER_VIDE, casier, 5, 0);
    expect(etat.lignes).toHaveLength(1);
    expect(motifsEncaissement(etat.lignes)[0]).toContain("en scellé");
  });

  it("garde le panier encaissable tant que le stock suffit", () => {
    // ⚠ Le cas qui attrape l'erreur de conception : une ligne posée EXACTEMENT
    // sur le disponible ne doit pas se compter contre elle-même.
    const etat = ajouter(PANIER_VIDE, casier, 4, 12); // tout le rayon, pile
    expect(motifsEncaissement(etat.lignes)).toEqual([]);
  });

  it("exclut la ligne editee de son propre controle de stock", () => {
    // Sans cette exclusion, ramener 4 casiers à 4 casiers serait refusé, la
    // ligne se comptant contre elle-même : le caissier ne pourrait plus rien
    // corriger dès qu'il a pris tout le rayon.
    const plein = ajouter(PANIER_VIDE, casier, 4, 0);
    const meme = reducteurPanier(plein, {
      type: "modifier", index: 0, saisie: { packages: 4, loose: 0 },
    });
    expect(meme.lignes[0].quantity).toBe(48);

    const reduit = reducteurPanier(plein, {
      type: "modifier", index: 0, saisie: { packages: 1, loose: 0 },
    });
    expect(reduit.lignes[0].quantity).toBe(12);
    expect(reduit.lignes[0].packageQuantity).toBe(1);
  });

  it("ignore une modification qui viderait la ligne", () => {
    // Retirer une ligne est une action explicite : une quantité à zéro laissée
    // dans le panier facturerait un article à 0, ce que le serveur accepterait.
    const plein = ajouter(PANIER_VIDE, casier, 1, 0);
    const apres = reducteurPanier(plein, {
      type: "modifier", index: 0, saisie: { packages: 0, loose: 0 },
    });
    expect(apres).toBe(plein);
  });

  it("retire du client ce qui n'a de sens qu'avec lui", () => {
    let etat = ajouter(PANIER_VIDE, detail, 0, 1);
    etat = reducteurPanier(etat, {
      type: "client",
      client: { id: "c1", name: "Kalume", phone: null, allow_credit: true, credit_limit: "0", current_balance: "0" },
    });
    etat = reducteurPanier(etat, { type: "cagnotte", montant: 500 });
    etat = reducteurPanier(etat, { type: "credit", actif: true, echeance: "2026-09-30" });
    expect(etat.cagnotte).toBe(500);

    // Retirer le client doit retirer la cagnotte et le crédit : les laisser
    // enverrait au serveur une cagnotte qui n'appartient à personne.
    etat = reducteurPanier(etat, { type: "client", client: null });
    expect(etat.cagnotte).toBe(0);
    expect(etat.aCredit).toBe(false);
    expect(etat.echeance).toBeNull();
  });

  it("oublie l'échéance quand la vente cesse d'être à crédit", () => {
    let etat = reducteurPanier(PANIER_VIDE, {
      type: "credit", actif: true, echeance: "2026-09-30",
    });
    etat = reducteurPanier(etat, { type: "credit", actif: false });
    expect(etat.echeance).toBeNull();
  });

  it("traite un produit à l'unité seule sans jamais compter de contenants", () => {
    const etat = ajouter(PANIER_VIDE, detail, 3, 2);
    expect(etat.lignes[0].packageQuantity).toBe(0);
    expect(etat.lignes[0].quantity).toBe(2);
  });

  it("vide tout, y compris le client et les règlements", () => {
    let etat = ajouter(PANIER_VIDE, detail, 0, 1);
    etat = reducteurPanier(etat, {
      type: "reglements",
      reglements: [{ cle: "r1", method: "m1", currency: "CDF", amount: "5000" }],
    });
    etat = reducteurPanier(etat, { type: "vider" });
    expect(etat).toEqual(PANIER_VIDE);
  });
});

/*
 * LA REMISE PAR LIGNE EST REVENUE (lot L12), ET SON PLAFOND AVEC ELLE.
 *
 * Elle avait été retirée faute d'écran : le plafond du marchand ne bornait plus
 * rien. Elle revient avec son écran (le sélecteur de quantité, en modification),
 * et le plafond voyage avec l'action - il est du jour, pas du panier. Le borner
 * à 100 laisserait saisir 45 % chez un marchand fermé à 20, et le serveur
 * refuserait la vente ENTIÈRE après l'impression du ticket.
 */
describe("la remise sur une ligne", () => {
  const avecUneLigne = () => ajouter(PANIER_VIDE, detail, 0, 2);

  it("se pose en pourcentage, sous le plafond du marchand", () => {
    const etat = reducteurPanier(avecUneLigne(), { type: "remiseLigne", index: 0, pourcentage: 10, plafond: 20 });
    expect(etat.lignes[0].discount_percentage).toBe(10);
  });

  it("est ramenée au plafond, jamais au-delà", () => {
    const etat = reducteurPanier(avecUneLigne(), { type: "remiseLigne", index: 0, pourcentage: 45, plafond: 20 });
    expect(etat.lignes[0].discount_percentage).toBe(20);
  });

  it("un plafond nul ferme la remise", () => {
    const etat = reducteurPanier(avecUneLigne(), { type: "remiseLigne", index: 0, pourcentage: 10, plafond: 0 });
    expect(etat.lignes[0].discount_percentage).toBe(0);
  });

  it("une ligne absente ne change rien", () => {
    const depart = avecUneLigne();
    expect(reducteurPanier(depart, { type: "remiseLigne", index: 5, pourcentage: 10, plafond: 20 })).toBe(depart);
  });
});

/**
 * Le motif opposé au caissier, dans l'ordre du serveur.
 *
 * Ces phrases sont la seule chose qu'un caissier reçoit quand la vente ne peut
 * pas se faire. Fausses, elles l'envoient chercher au dépôt une marchandise
 * interdite à la vente, ou synchroniser un appareil qui est à jour.
 */
describe("motifDeRefus", () => {
  const saisie = { packages: 0, loose: 1 };

  it("laisse passer un ajout possible", () => {
    expect(motifDeRefus(casier, [], { packages: 1, loose: 0 })).toBeNull();
  });

  it("NE REFUSE PLUS un article sous inventaire : il s'ajoute", () => {
    // Sa carte était inerte et l'ajout refusé : le caissier ne pouvait même
    // pas le chiffrer sur une proforma. C'est l'ENCAISSEMENT qui se ferme.
    const bloque = { ...casier, verrou_inventaire: "INV-0001" };
    expect(motifDeRefus(bloque, [], saisie)).toBeNull();
    const etat = ajouter(PANIER_VIDE, bloque, 0, 1);
    expect(etat.lignes).toHaveLength(1);
  });

  it("le VERROU se DIT à l'ajout, et passe avant le stock", () => {
    // L'ordre du serveur : `SaleCreateSerializer.validate` refuse les produits
    // bloqués avant de regarder les quantités. Dire « stock insuffisant » sur
    // un article sous inventaire enverrait le caissier chercher au dépôt une
    // marchandise qui est là, mais interdite à la vente.
    const bloque = { ...casier, stock_quantity: 0, stock_packages: 0, stock_loose: 0,
                     verrou_inventaire: "INV-0001" };
    const motif = avertissementDeStock(bloque, [], saisie)!;

    expect(motif).toContain("INV-0001");
    expect(motif).not.toContain("Stock insuffisant");
  });

  it("NE REFUSE PLUS sur le stock : c'est un avertissement", () => {
    // Le motif de refus est réservé à ce qui ferme réellement l'ajout, et le
    // stock n'en fait plus partie. L'information, elle, ne se perd pas : elle
    // passe par `avertissementDeStock`, qui ne ferme aucun bouton.
    const vide = { ...casier, stock_quantity: 0, stock_packages: 0, stock_loose: 0 };
    expect(motifDeRefus(vide, [], saisie)).toBeNull();
    expect(avertissementDeStock(vide, [], saisie)).toContain("Stock insuffisant");
  });

  it("distingue un stock INCONNU d'un stock nul", () => {
    // Relevé à l'écran : « Stock insuffisant : 0 en stock. » sous une carte
    // qui annonçait « Stock inconnu ». Deux affirmations contradictoires sur
    // le même écran, et le caissier ne sait ni laquelle croire ni quoi faire.
    const inconnu = { ...casier, stock_quantity: null, stock_packages: null, stock_loose: null };
    const motif = avertissementDeStock(inconnu, [], saisie)!;

    expect(motif).toContain("Aucun stock de Primus 65cl dans cet entrepôt");
    expect(motif).not.toContain("0 en stock");
  });

  it("garde « 0 en stock » sur un zéro RÉELLEMENT enregistré", () => {
    // Un zéro enregistré est une information certaine. La noyer dans
    // « inconnu » ferait chercher une synchronisation là où il faut
    // réapprovisionner.
    const vide = { ...casier, stock_quantity: 0, stock_packages: 0, stock_loose: 0 };
    const motif = avertissementDeStock(vide, [], saisie)!;

    expect(motif).toContain("Stock insuffisant");
    expect(motif).not.toContain("Aucun stock de");
  });

  it("réétiquette le stock INCONNU de la même façon à l'encaissement", () => {
    // Deux phrases différentes pour le même manque feraient croire à deux
    // problèmes distincts.
    const inconnu = { ...casier, stock_quantity: null, stock_packages: null, stock_loose: null };
    const etat = ajouter(PANIER_VIDE, inconnu, 0, 1);
    expect(motifsEncaissement(etat.lignes)[0]).toContain("Aucun stock de Primus 65cl");
  });

  it("un stock inconnu FERME l'encaissement : le découvert n'existe plus", () => {
    // Il l'ouvrait quand l'entrepôt « tolérait le découvert », ou quand la
    // caisse n'avait pas d'entrepôt : on encaissait alors sans aucune borne.
    const inconnu = { ...casier, stock_quantity: null, stock_packages: null, stock_loose: null };
    const etat = ajouter(PANIER_VIDE, inconnu, 0, 1);
    expect(etat.lignes).toHaveLength(1);
    expect(motifsEncaissement(etat.lignes)).toHaveLength(1);
  });

  it("rend le motif du NOYAU quand le stock est simplement trop court", () => {
    const motif = avertissementDeStock(casier, [], { packages: 99, loose: 0 })!;
    expect(motif).toContain("Stock insuffisant");
    expect(motif).toContain("Primus 65cl");
  });

  it("le VERROU ferme l'encaissement, en nommant la session, avant le stock", () => {
    const bloque = { ...casier, stock_quantity: 0, stock_packages: 0, stock_loose: 0,
                     verrou_inventaire: "INV-0002" };
    const etat = ajouter(PANIER_VIDE, bloque, 0, 1);
    const motifs = motifsEncaissement(etat.lignes);
    expect(motifs).toHaveLength(1);
    expect(motifs[0]).toContain("INV-0002");
    expect(motifs[0]).not.toContain("Stock insuffisant");
  });

  it("le verrou RELU de la base fait foi sur celui de l'article", () => {
    // L'inventaire a démarré APRÈS la mise au panier : l'article du panier se
    // croit libre, la base dit le contraire. Le serveur suivra la base.
    const etat = ajouter(PANIER_VIDE, casier, 0, 1);
    expect(motifsEncaissement(etat.lignes)).toEqual([]);
    const vivants = new Map([["p1", "INV-0003"], ["absent-du-panier", "INV-0003"]]);
    expect(motifsEncaissement(etat.lignes, vivants)[0]).toContain("INV-0003");
    // Et seuls les articles DU PANIER y entrent.
    expect([...verrousDuPanier(etat.lignes, vivants).keys()]).toEqual(["p1"]);
  });

  it("un inventaire clos depuis la mise au panier ne ferme plus rien", () => {
    const bloque = { ...casier, verrou_inventaire: "INV-0004" };
    const etat = ajouter(PANIER_VIDE, bloque, 0, 1);
    expect(motifsEncaissement(etat.lignes, new Map())).toEqual([]);
  });
});

describe("le périmé ferme l'encaissement", () => {
  it("une demande qui touche la part périmée ne s'encaisse pas, et le dit", () => {
    // 10 savons, dont 7 périmés : 3 se vendent, pas 5.
    const etat = ajouter(PANIER_VIDE, { ...detail, stock_expired: 7 }, 0, 5);
    const motifs = motifsEncaissement(etat.lignes);
    expect(motifs).toHaveLength(1);
    expect(motifs[0]).toContain("Savon");
    expect(motifsEncaissement(ajouter(PANIER_VIDE, { ...detail, stock_expired: 7 }, 0, 3).lignes)).toEqual([]);
  });

  it("la part RELUE de la base fait foi sur celle de l'article", () => {
    // Le lot a passé sa date (ou a été daté) après la mise au panier.
    const etat = ajouter(PANIER_VIDE, detail, 0, 5);
    expect(motifsEncaissement(etat.lignes)).toEqual([]);
    expect(motifsEncaissement(etat.lignes, null, null, new Map([["p2", 7]]))).toHaveLength(1);
    // Et un lot retiré depuis rouvre l'encaissement.
    const perime = ajouter(PANIER_VIDE, { ...detail, stock_expired: 7 }, 0, 5);
    expect(motifsEncaissement(perime.lignes, null, null, new Map())).toEqual([]);
  });
});

/**
 * La remise globale, bornée À LA SAISIE.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE CHAMP MONTRAIT 999 999 PENDANT QUE LE TOTAL APPLIQUAIT LE PLAFOND.   │
 * │                                                                          │
 * │ `basketTotals` borne déjà l'EFFET (`min(saisie, sous-total - remises de  │
 * │ ligne)`), et c'est la seule borne que le serveur oppose : le corps envoyé │
 * │ est donc juste, et le total affiché aussi. Ce qui était faux, c'est le    │
 * │ CHAMP : il gardait le nombre tapé.                                       │
 * │                                                                          │
 * │ Le caissier annonce alors une remise de 999 999 à son client, lit un      │
 * │ total qui ne la reflète pas, et ne peut pas savoir lequel des deux croire.│
 * │ Le corriger dans l'écran l'aurait laissé à refaire au prochain écran qui  │
 * │ saisit une remise ; ici l'état ne peut plus prendre de valeur impossible. │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("plafond de la remise globale", () => {
  const panierDe = (packages: number, loose: number) =>
    ajouter(PANIER_VIDE, casier, packages, loose);

  const remiser = (etat: EtatPanier, montant: number) =>
    reducteurPanier(etat, { type: "remiseGlobale", montant });

  it("borne la saisie au total remisable", () => {
    // Un casier vendu AU PRIX DE GROS : 50 000, et non douze fois le prix de
    // détail. C'est `lineGross` qui en décide, et le plafond en découle.
    const etat = remiser(panierDe(1, 0), 999999);
    expect(etat.remiseGlobale).toBe(50000);
  });

  it("laisse passer une remise possible", () => {
    expect(remiser(panierDe(1, 0), 15000).remiseGlobale).toBe(15000);
  });

  it("refuse une remise négative", () => {
    expect(remiser(panierDe(1, 0), -50).remiseGlobale).toBe(0);
  });

  it("RABAISSE la remise quand une ligne est retirée", () => {
    // Le cas que borner à la seule saisie manquerait : la remise devient
    // impossible APRÈS coup, et le champ garderait un nombre que le total ne
    // reflète plus. Un casier (50 000) plus dix savons (50 000) : 100 000.
    let etat = remiser(ajouter(panierDe(1, 0), detail, 0, 10), 90000);
    expect(etat.remiseGlobale).toBe(90000);

    etat = reducteurPanier(etat, { type: "retirer", index: 0 });
    expect(etat.remiseGlobale).toBe(50000);
  });

  it("RABAISSE la remise quand une ligne est réduite", () => {
    let etat = remiser(panierDe(2, 0), 120000);
    // Déjà ramenée à 100 000 par la saisie : deux casiers, au prix de gros.
    expect(etat.remiseGlobale).toBe(100000);

    etat = reducteurPanier(etat, {
      type: "modifier", index: 0, saisie: { packages: 1, loose: 0 },
    });
    expect(etat.remiseGlobale).toBe(50000);
  });

  it("tombe à zéro quand le panier se vide de ses lignes", () => {
    let etat = remiser(panierDe(1, 0), 50000);
    etat = reducteurPanier(etat, { type: "retirer", index: 0 });
    expect(etat.remiseGlobale).toBe(0);
  });

  it("ne REMONTE jamais une remise d'elle-même", () => {
    // Ajouter un article n'accorde pas une remise que personne n'a saisie.
    const etat = reducteurPanier(remiser(panierDe(1, 0), 1000), {
      type: "ajouter", article: detail, saisie: { packages: 0, loose: 5 }, prix: 100,
    });
    expect(etat.remiseGlobale).toBe(1000);
  });
});

/**
 * Le seuil d'ajout, et la devise d'annonce.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE RÉDUCTEUR REFUSAIT « 0,5 », EN SILENCE.                               │
 * │                                                                          │
 * │ Quatre sites de ce fichier bornaient à `< 1`. Le sélecteur de quantité   │
 * │ ouvrait pourtant son bouton « Ajouter » - il avait, lui, été porté au    │
 * │ seuil du serveur - et le caissier appuyait sans que rien n'entre au      │
 * │ panier. Un refus muet sur le geste le plus fréquent du comptoir.         │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
describe("Seuil d'ajout et devise de ligne", () => {
  const auPoids = {
    ...detail,
    id: "p-poids",
    name: "Farine",
    stock_quantity: 25,
  } satisfies ArticlePos;

  it("accepte un demi, que le serveur accepte aussi", () => {
    const etat = reducteurPanier(PANIER_VIDE, {
      type: "ajouter",
      article: auPoids,
      saisie: { packages: 0, loose: 0.5 },
      prix: 1500,
    });
    expect(etat.lignes).toHaveLength(1);
    expect(etat.lignes[0].quantity).toBe(0.5);
  });

  it("refuse toujours une saisie vide", () => {
    const etat = reducteurPanier(PANIER_VIDE, {
      type: "ajouter",
      article: auPoids,
      saisie: { packages: 0, loose: 0 },
      prix: 1500,
    });
    expect(etat.lignes).toHaveLength(0);
  });

  it("porte la devise d'annonce quand elle est donnée", () => {
    const etat = reducteurPanier(PANIER_VIDE, {
      type: "ajouter",
      article: auPoids,
      saisie: { packages: 0, loose: 2 },
      prix: 1500,
      devise: "USD",
    });
    expect(etat.lignes[0].priceCurrency).toBe("USD");
  });

  it("laisse la ligne suivre la facture quand aucune devise n'est donnée", () => {
    const etat = reducteurPanier(PANIER_VIDE, {
      type: "ajouter",
      article: auPoids,
      saisie: { packages: 0, loose: 2 },
      prix: 1500,
    });
    expect(etat.lignes[0].priceCurrency).toBeUndefined();
  });
});
