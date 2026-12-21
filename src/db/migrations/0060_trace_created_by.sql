-- Sign traces like notes: who made a trace over /mcp (a member token's signature, src/mcp/caller.ts currentCaller()),
-- the same text oracle_learn writes to oracle_documents.created_by. NULL = unsigned (every trace before this, REST, master token).
-- Additive only. Hand-written like 0056/0059: the journal tail has no meta snapshot since 0030.
ALTER TABLE `trace_log` ADD COLUMN `created_by` text;
