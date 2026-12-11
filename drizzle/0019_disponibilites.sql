CREATE TABLE `product_availabilities` (
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`is_deleted` integer NOT NULL,
	`deleted_at` integer,
	`product_id` text NOT NULL,
	`warehouse_id` text NOT NULL,
	`since` integer NOT NULL,
	`by_id` text
);
--> statement-breakpoint
CREATE INDEX `product_availabilities_warehouse_id_product_id_idx` ON `product_availabilities` (`warehouse_id`,`product_id`);--> statement-breakpoint
CREATE INDEX `product_availabilities_product_id_idx` ON `product_availabilities` (`product_id`);