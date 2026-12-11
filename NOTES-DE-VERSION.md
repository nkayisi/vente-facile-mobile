# Notes de version, `vf-marchand`

Ce qu'on colle dans le champ **« Nouveautés »** de Google Play Console, à chaque
publication, et ce qu'on envoie aux marchands.

> ⚠ **CONTRAINTES DE PLAY, À NE PAS DÉCOUVRIR À L'ENVOI**
>
> - **500 caractères maximum**, par langue. Au-delà, Play refuse le champ.
> - **Une note par langue déclarée sur la fiche.** Une langue sans note affiche
>   celle de la langue par défaut.
> - Texte brut : les retours à la ligne et les puces `•` passent, le gras et les
>   liens non.
> - ⚠ **Pas de prix, pas de promotion, pas de superlatif** : Play refuse les
>   notes qui ressemblent à une publicité, et une mention de prix périme.
>
> La longueur de chaque note est mesurée ci-dessous. Toute modification se
> remesure avant l'envoi, et c'est une limite de CARACTÈRES, pas d'octets : les
> accents comptent pour un.

> ⚠ **CE QU'ON N'ÉCRIT PAS, ET POURQUOI**
>
> - **Aucune durée d'essai.** Elle est réglable en base (`GlobalConfig.trial_days`)
>   et une note publiée, elle, ne se corrige pas sans republier. Relevé le
>   2026-10-21 : la base dit 15 jours et le site en annonce 14.
> - **Les rapports ne sont jamais présentés comme fonctionnant hors ligne.** Ils
>   exigent le réseau, délibérément : leurs agrégats viennent du serveur, et les
>   recalculer sur le terminal donnerait deux chiffres pour le même
>   établissement. La promesse « sans réseau » porte sur la VENTE et sur
>   l'impression du ticket, jamais sur l'analyse.
> - **Aucune marque d'imprimante.** Le parc est hétérogène, et nommer un modèle
>   ferait conclure à l'incompatibilité de tous les autres.

---

## 3.3.0 (`versionCode` 15, pas encore compilée) · les articles par entrepôt, les péremptions, le bénéfice, le bilan de caisse

Le numéro est posé dans `app.config.ts` ; `pnpm verifier:version` refuse un `versionCode` qui ne
monte pas. Cette note couvre les cinq lots livrés depuis la 3.2.0 et jamais compilés.

### Français (`fr-FR`) · 491 caractères

```
Vente Facile 3.3

• Chaque entrepôt a ses articles : un article ne se vend et ne se stocke que là où il est disponible.
• Péremptions : lots datés, alertes, et le périmé ne se vend plus.
• Bénéfice : seules les charges payées réduisent le net.
• Chaque dépense a sa nature : charge, achat, retrait ou équipement.
• Les ventes à crédit comptent au tableau de bord, les retours en sont déduits.
• Bilan de caisse : actif, passif et synthèse.
• Texte plus grand, boutons plus faciles à toucher.
```

### Ce que porte cette version

Référence interne, pas du texte de magasin.

- **Les dates de péremption** (session du 2026-12-09) : un écran Péremptions (périmés, bientôt,
  sans date, tous les lots) où l'on retire un lot périmé, renseigne les dates d'une marchandise
  sans date, ou corrige un lot, hors ligne ; la section Lots de la fiche d'un rayon ; deux
  alertes au tableau de bord. Le comptoir ferme « Encaisser » sur une quantité qui toucherait
  un lot périmé, comme le serveur (`lot_perime`). Un article se marque « Périssable » à sa
  création ; ses entrées exigent alors une date, jamais passée. Fenêtre d'alerte réglée par
  l'établissement. Migration locale `0021` (marque d'acte `regle_peremption`, fenêtre). ⚠ Un
  terminal 3.2.0 ne marque pas ses actes : le serveur les tolère (périmé vendu en dernier, entrée
  sans date acceptée), et c'est tracé.
- **Les articles par entrepôt** (session du 2026-12-09) : un article n'est disponible que là où
  on l'a rendu disponible, avec ou sans stock. Le comptoir, les recherches et les feuilles de
  stock ne proposent que les disponibles de leur entrepôt ; un article qui existe ailleurs le
  dit, sans proposer de le recréer. Fiche article (section Disponibilité), articles d'un
  entrepôt (ajouter, retirer, copier), entrepôts à l'import et à la création. Nouvelle table
  tirée `product_availabilities` (migration locale `0019`), déclarée par la capacité
  `assortiment` : la règle ne s'applique qu'une fois la table tirée en entier. ⚠ **Ordre** :
  serveur et web d'abord, ce binaire ensuite, puis `android_minimum_version` à `3.3.0` une fois
  diffusé ; entre-temps, un terminal 3.2.0 montre tout le catalogue, et ses ventes d'un article
  indisponible partent en « Opérations à corriger ».
- **Le bénéfice** (session du 2026-12-08) : le brut du tableau de bord est celui des rapports
  (CA hors taxe après remises et retours, moins le coût des articles vendus ; toute vente émise,
  crédit compris, ventes en file comprises) ; l'onglet Bénéfices sépare brut, charges payées par
  catégorie, net et « sorties qui ne réduisent pas le bénéfice » ; le rapport par entrepôt
  aussi. ⚠ **Le net remonte chez un marchand qui saisissait ses achats de marchandises en
  dépense**, une fois la nature de la catégorie confirmée : ils étaient retirés deux fois.
- La nature d'une catégorie de dépense se choisit au terminal, et une nature PROPOSÉE par le
  serveur se tranche d'un geste, hors ligne compris. Migration locale `0018`, et la table des
  catégories se retire une fois en entier (révision de tirage).
- Le bilan de caisse (Actif, Passif, Synthèse) et une colonne par devise dans les rapports de
  caisse.
- Le texte à la taille standard des applications, des cibles tactiles de 48 points, et la
  police du système suivie jusqu'à 1,3. ⚠ Toute la géométrie bouge : passer les écrans les plus
  denses à l'œil après compilation.
- JavaScript seul, aucun module natif ajouté ; mais il n'atteint le parc qu'avec une nouvelle
  compilation, faute de mise à jour par-dessus l'air.
- ⚠ **Ordre de déploiement** : le serveur (migration `cashbook/0013`) avant ce binaire. Un
  binaire 3.2.0 reste compatible : son rapport par entrepôt lit les charges et le bénéfice net
  sous ses anciens libellés « Dépenses » et « Résultat », et il lit `0` un net que le serveur
  ne calcule pas (filtre utilisateur).

---

## 3.2.0 (`versionCode` 14) · le comptoir, l'imprimante et la journée

Les utilisateurs du Play Store sont en **3.0.0** : la 3.1.0 n'a jamais été publiée
(voir sa section). Cette note couvre donc tout depuis la 3.0.0, tablette comprise.

### Français (`fr-FR`) · 470 caractères

```
Vente Facile 3.2

• S'adapte aux tablettes, en portrait comme en paysage. Sur téléphone, rien ne change.
• Comptoir plus lisible : prix avec leur équivalent, total affiché dans la devise que le client paie.
• Lecteur de codes intégré, imprimantes USB et réseau.
• « Ma journée » : vos ventes, encaissements et dépenses du jour, même sans réseau.
• Le logo de votre boutique sur les tickets, les photos des articles visibles partout.
• Code de parrainage à l'inscription.
```

### Ce que porte cette version

Référence interne, pas du texte de magasin.

- Tout ce que portait la 3.1.0 (disposition adaptative, comptoir au scan, dépense payée hors
  ligne, création d'article depuis une recherche, repli du Keystore)
- Comptoir : cartes, prix avec équivalent, devise active à l'encaissement, après-vente en
  modale ; règles de la carte et de l'encaissement venues de `core` v0.9.5
- ⚠ Deux modules natifs locaux (`lecteur-codes`, `imprimante-cablee`) : nouveau binaire
  obligatoire, aucune mise à jour par-dessus l'air
- « Ma journée » calculée sur le terminal, hors ligne, avec ses filtres et son ticket ; le
  document A4 exige le réseau
- Rapports : « Tous » se demande au serveur
- Logo des tickets servi par le serveur et gardé hors ligne ; photos d'articles préchargées ;
  les envois de fichiers (photo, import, logo) partent enfin
- Inscription : téléphone du propriétaire seul, pays avant devise, code de parrainage
- ⚠ Ordre de déploiement : le serveur avant ce binaire (vérifié le 2026-11-30, la production
  porte toutes ses routes)
- Livrée en **deux formats, même code, même `versionCode`** : l'AAB pour le Play Store, et un
  APK universel tiré de cet AAB (`bundletool`) pour les terminaux sans Play Store. ⚠ Les deux
  ne sont pas interchangeables sur un même appareil : l'APK est signé de `smizone.keystore`,
  la version du Play Store de la clé de signature d'application déclarée dans Play Console
  (celle de Google par défaut). Un appareil reste sur le canal par lequel il a été installé

---

## 3.1.0 (`versionCode` 13) · la même application, sur toutes les tailles d'écran

> ⚠ **Jamais publiée en production.** Compilée le 2026-11-21 pour la préproduction seule
> (`com.smizone.app.preview`). Son contenu est repris par la 3.2.0.

### Français (`fr-FR`) · 454 caractères

```
Vente Facile 3.1

• S'adapte aux tablettes, en portrait comme en paysage. Sur téléphone, rien ne change.
• Sur grand écran : le menu reste ouvert, le panier se tient à côté des articles, la liste et la fiche s'affichent ensemble.
• Scannez un article : la saisie de quantité s'ouvre aussitôt.
• Créez un article depuis une recherche sans résultat.
• Payez une dépense même sans réseau, reçu compris.
• Connexion rétablie sur certains terminaux de caisse.
```

### Ce que porte cette version

Référence interne, pas du texte de magasin.

- Disposition adaptative (lots 1 à 7, branche `tablette-adaptative`) : trois classes de
  fenêtre (moins de 600, 600 à 1023, 1024 et plus), barre latérale fixe ou rail sur tablette,
  comptoir à deux volets, liste et fiche côte à côte, gabarits par famille d'écrans,
  rotation libre sur tablette et portrait verrouillé sur téléphone
- Comptoir au scan, création d'article depuis une recherche, dépense payée hors ligne et reçu
  au paiement (2026-11-20)
- Connexion sur un terminal dont le Keystore est en panne : repli fichier (2026-11-21)
- Devis : la conversion sort la marchandise du stock
- ⚠ Nouveau module natif (`expo-screen-orientation`) : nouveau binaire obligatoire, aucune mise
  à jour par-dessus l'air

---

## 3.0.0 (`versionCode` 12) · chacun voit d'abord son travail

### Français (`fr-FR`) · 411 caractères

```
Vente Facile 3.0

• Chacun voit d'abord son travail : le caissier ses ventes, le gérant ses entrepôts. Les filtres élargissent.
• La fidélité devient une cagnotte en argent.
• Approvisionnez plusieurs articles en une fois.
• Créez un client depuis l'encaissement, même sans réseau.
• Le stock ne passe plus sous zéro : l'encaissement nomme les articles en cause.
• Le menu et la barre du bas suivent vos droits.
```

### Ce que porte cette version

Référence interne, pas du texte de magasin.

- Numérotée 3.0.0 et `versionCode` 12 le 2026-11-16, à la place de la 1.1.0 (`versionCode` 4)
  compilée le même jour : le versionCode est désormais tenu dans `app.config.ts`, plus par EAS
- Le défaut de chaque rôle (décision du 2026-11-16) : un caissier ne voit que ses données, un
  gérant ses entrepôts ; « Voir tout dans son entrepôt » et « Consulter tous les entrepôts »
  ouvrent des CHOIX, jamais un défaut élargi
- Entrepôts : lire n'est plus agir, annuaire, plus de stock négatif (lots E1 à E8)
- Fidélité en argent, approvisionnement de masse, historique client (2026-11-08 et 09)
- Client créé à l'encaissement, barre et tiroir selon les droits (2026-11-14)
- Ingestion tolérante : `allow_negative_stock` retirée du terminal (E10a)
- ⚠ **Le serveur doit être déployé AVANT la publication** : ce binaire lit
  `perimetre_version`, l'annuaire et le défaut des listes, absents d'un serveur antérieur.
- ⚠ **La version minimale ne se relève qu'APRÈS la diffusion** (`/admin/application`) ; puis
  E10b (retrait serveur de `allow_negative_stock`).

---

## 1.0.0 (`versionCode` 1) · première publication

### Français (`fr-FR`) · 435 caractères

```
Première version de Vente Facile.

Votre caisse, votre stock et le crédit de vos clients, sur un seul terminal.

• Vendez même sans réseau : le ticket s'imprime, et la vente part dès que la connexion revient
• Francs et dollars, jamais additionnés
• Comptez en casiers et en bouteilles, pas en unités
• Crédit client, échéances et créances à relancer
• Stock, inventaire, dépenses et rapports
• Imprimante du terminal, Bluetooth ou PDF
```

### Anglais (`en-US`) · 416 caractères

À ne remplir **que si** la fiche déclare `en-US`. Le marché visé est la RDC, donc
le français est la langue de référence.

```
First release of Vente Facile.

Your till, your stock and your customers' credit, on a single device.

• Sell with no network: the receipt prints, and the sale syncs once you are back online
• Congolese francs and US dollars, never added together
• Count in crates and bottles, not in units
• Customer credit, due dates and receivables
• Stock, stocktaking, expenses and reports
• Built-in, Bluetooth or PDF printing
```

### Version longue

Pour un message aux marchands, ou la page de nouveautés du site. **Ne va pas dans
Play** : hors limite, et Play refuse ce registre.

```
Vente Facile est maintenant sur Google Play.

Tenez votre commerce, même sans réseau.

LA CAISSE
Vendez au comptoir, encaissez en espèces, en mobile money ou à crédit, et imprimez
le ticket sur place. Le terminal n'attend pas la connexion : la vente est
enregistrée tout de suite, elle part au serveur dès que le réseau revient. Le
numéro du ticket est définitif dès l'impression, donc un client qui revient avec
son papier peut toujours prouver son paiement.

LE GROS ET LE DÉTAIL
Un rayon qui porte 3 casiers scellés et 7 bouteilles isolées s'affiche comme tel,
et jamais comme un total d'unités. Vendez au casier ou à la bouteille, ouvrez un
contenant quand il le faut, et le stock suit.

LES FRANCS ET LES DOLLARS
Facturez dans une monnaie, encaissez dans une autre, rendez la monnaie dans une
troisième. Les deux ne sont jamais additionnées, et le taux retenu est celui du
jour de la vente.

LE CRÉDIT CLIENT
Accordez du crédit, fixez une échéance, suivez qui doit quoi et depuis combien de
temps. Les créances se trient par ancienneté, et vous appelez votre client depuis
l'écran.

LE RESTE
Stock et entrepôts, inventaire et comptage, transferts, réquisitions, devis et
retours, livre de caisse et dépenses, rapports, équipe et droits.

Le même établissement sur votre téléphone, votre terminal de caisse et votre
ordinateur.
```

### Ce que porte cette version

Référence interne, pas du texte de magasin.

- Point de vente hors ligne, impression du ticket et numérotation par appareil
- Stock, entrepôts, transferts, ajustements, réquisitions, déconditionnement
- Inventaire et feuille de comptage
- Clients, crédit, créances par ancienneté, fournisseurs
- Livre de caisse, dépenses, clôture Z
- Devis, retours de vente, documents imprimés
- Rapports (huit rubriques, servies par le serveur)
- Équipe, droits, parc de caisses, abonnement et paiement mobile
- 68 écrans, 1797 tests
