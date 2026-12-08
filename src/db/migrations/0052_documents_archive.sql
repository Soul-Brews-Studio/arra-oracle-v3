-- Archive keeps where a note came from and when it left (docs/memory-tiers/SPEC.md, Studio Archive tab):
-- previous_tier = the tier it sat on when it was moved to archive, archived_at = when. Both NULL otherwise.
-- Additive on purpose (src/storage/migration-repair.ts can adopt a database that already has them).
ALTER TABLE oracle_documents ADD COLUMN previous_tier text;
--> statement-breakpoint
ALTER TABLE oracle_documents ADD COLUMN archived_at integer;
