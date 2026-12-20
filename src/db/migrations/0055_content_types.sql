-- Content types (src/content-types/): every memory is a node of one type. The base provenance fields are real columns of
-- oracle_documents (Drupal base fields); a type's own fields go to node_field, one row per value. The FILE is the truth
-- (frontmatter), both are rebuilt when the note is indexed. created_by is ingested_by, indexed_at ingested_at, source_file
-- source_ref, valid_time valid_from: those columns keep their meaning.
-- Additive only, on purpose: src/storage/migration-repair.ts can then adopt a database that already has the columns.
-- Hand-written like 0045/0050/0053/0054: the journal tail has no meta snapshot since 0030.
ALTER TABLE `oracle_documents` ADD COLUMN `said_by` text;
--> statement-breakpoint
ALTER TABLE `oracle_documents` ADD COLUMN `posted_by` text;
--> statement-breakpoint
ALTER TABLE `oracle_documents` ADD COLUMN `machine` text;
--> statement-breakpoint
ALTER TABLE `oracle_documents` ADD COLUMN `said_at` integer;
--> statement-breakpoint
ALTER TABLE `oracle_documents` ADD COLUMN `room` text;
--> statement-breakpoint
ALTER TABLE `oracle_documents` ADD COLUMN `source_kind` text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_documents_tenant_said_by` ON `oracle_documents` (`tenant_id`,`said_by`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_documents_tenant_room` ON `oracle_documents` (`tenant_id`,`room`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_documents_tenant_said_at` ON `oracle_documents` (`tenant_id`,`said_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `node_field` (
	`tenant_id` text DEFAULT 'default' NOT NULL,
	`node_id` text NOT NULL,
	`field` text NOT NULL,
	`delta` integer DEFAULT 0 NOT NULL,
	`value_text` text,
	`value_num` real,
	PRIMARY KEY(`node_id`, `field`, `delta`),
	FOREIGN KEY (`node_id`) REFERENCES `oracle_documents`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_node_field_text` ON `node_field` (`tenant_id`,`field`,`value_text`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_node_field_num` ON `node_field` (`tenant_id`,`field`,`value_num`);
