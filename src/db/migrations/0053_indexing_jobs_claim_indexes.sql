-- The claim query read the whole job table (#3181): 0.33-0.83 s per claim over 953k rows, SCAN indexing_jobs + a temp B-tree.
-- One small partial index per status the claim reads, each matched by a literal `status = '<x>'` term (src/indexer/jobs-claim.ts).
-- Additive only, like 0050: the old idx_indexing_jobs_pending stays for the pending+claimed counts (queueDepth).
-- Hand-written like 0045/0047/0050: the journal tail has no meta snapshot since 0030.
CREATE INDEX IF NOT EXISTS `idx_indexing_jobs_next` ON `indexing_jobs` (`model_key`,`created_at`) WHERE status = 'pending';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_indexing_jobs_claimed` ON `indexing_jobs` (`model_key`,`claimed_at`) WHERE status = 'claimed';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_indexing_jobs_error` ON `indexing_jobs` (`model_key`,`created_at`) WHERE status = 'error';
