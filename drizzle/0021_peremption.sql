-- Les dates de péremption (2026-12-09).
--
-- La marque d'acte : un acte mis en file alors que les lots n'étaient pas
-- tirés en entier lit faux, et le serveur le tolère (voir
-- `apps.inventory.peremption.tolerance_peremption`). Un acte déjà en file
-- d'un binaire antérieur lit faux, et c'est juste.
ALTER TABLE `outbox_operations` ADD `regle_peremption` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- ⚠ DEFAULT obligatoire : SQLite refuse une colonne NOT NULL sans défaut sur
-- une table habitée, et la migration échouerait au démarrage d'un terminal en
-- service. La table est re-tirée en entier (révision de son périmètre au
-- serveur) : 30 n'est que la valeur d'attente.
ALTER TABLE `organization_settings` ADD `expiry_warning_days` integer DEFAULT 30 NOT NULL;
