-- Text fingerprints (src/indexer/duplicate-marks.ts): one row per document, the sha256 of its normalised stored text and its
-- length. The indexer writes the row with the document; `bun src/indexer/duplicates-cli.ts --backfill` fills it for rows that
-- were indexed before. A document whose fingerprint equals a live document of ANOTHER project is marked superseded by the
-- first-indexed one (reason `identity:dup-text:v1 ...`), so search shows the note once. Side table, not a column:
-- oracle_documents already has 15 indexes and sits on the hot upsert path.
-- Additive only: a new table and its index, nothing in oracle_documents changes. (0056 belongs to the index_hash change.)
-- Hand-written like 0045/0050/0053/0054/0055: the journal tail has no meta snapshot since 0030.
CREATE TABLE IF NOT EXISTS `oracle_text_fingerprint` (
	`doc_id` text PRIMARY KEY NOT NULL,
	`tenant_id` text DEFAULT 'default' NOT NULL,
	`fingerprint` text NOT NULL,
	`chars` integer NOT NULL,
	FOREIGN KEY (`doc_id`) REFERENCES `oracle_documents`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_text_fingerprint_lookup` ON `oracle_text_fingerprint` (`tenant_id`,`fingerprint`);
