-- The /memory tier list was slow on Learning (2.2-2.8 s per page, 483k rows): its two queries (COUNT DISTINCT source_file,
-- and GROUP BY source_file ORDER BY MIN(created_at)) used idx_documents_tier(tier) and read every row from the table.
-- A covering index answers both from the index alone. Measured on a copy of the live DB (09 Dec): 1.741 s -> 0.116 s and
-- 0.734 s -> 0.153 s, same 50 rows. Build: 3.2 s. Additive only: idx_documents_tier stays (tierCounts reads it).
-- Hand-written like 0045/0047/0050/0053: the journal tail has no meta snapshot since 0030.
CREATE INDEX IF NOT EXISTS `idx_documents_tier_source` ON `oracle_documents` (`tier`,`source_file`,`created_at`,`id`);
