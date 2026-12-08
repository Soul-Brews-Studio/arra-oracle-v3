-- Memory tiers (docs/memory-tiers/SPEC.md): every document sits on one tier, a user-editable shelf (setting
-- memory.tiers). The column is written by the indexer (src/tiers/resolve.ts); 0051 backfills old rows from their type.
-- Additive only, on purpose: src/storage/migration-repair.ts can then adopt a database that already has the column.
-- Hand-written like 0045/0047: the journal tail has no meta snapshot since 0030.
ALTER TABLE oracle_documents ADD COLUMN tier text DEFAULT 'learning' NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_documents_tier ON oracle_documents(tier);
