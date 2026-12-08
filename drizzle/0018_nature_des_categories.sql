-- La nature d'une categorie de depense : ce qui decide si elle reduit le
-- benefice net (seule une `charge` le reduit).
--
-- ⚠ `DEFAULT 'charge'` n'est pas facultatif : SQLite refuse d'ajouter une
-- colonne NOT NULL sans defaut a une table habitee, c'est-a-dire sur tout
-- terminal en service, et la migration echouerait AU DEMARRAGE. C'est aussi la
-- valeur du serveur pour toute categorie existante.
--
-- Aucune remise a zero du point de reprise : le serveur porte une revision sur
-- `expense_categories`, qui fait retirer la table en entier une fois, avec les
-- natures proposees. Tant que le serveur n'est pas a jour, il ne nomme pas la
-- colonne, l'ingestion ne l'ecrit pas, et toute categorie reste une charge.
ALTER TABLE `expense_categories` ADD `nature` text DEFAULT 'charge' NOT NULL;--> statement-breakpoint
ALTER TABLE `expense_categories` ADD `nature_proposee` text;
