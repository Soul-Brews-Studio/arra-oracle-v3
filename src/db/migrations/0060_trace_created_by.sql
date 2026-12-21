-- #3374: trace_log.created_by, the owner of a session trace written through host.traces (SDK 0.3.0).
-- Owner = 'plugin:<name>'; NULL = every trace before this migration plus every REST/MCP trace (createTrace never sets it).
-- Also (tenant_id, session_id) lookup and a partial UNIQUE index: one owned session trace per space and session id.
-- Additive only, hand-written like 0056/0059 (no meta snapshot). `when` differs from wip/traces-t1-server's 0060 on purpose
-- (1797512400000): migrationRecorded matches on created_at, so a db that ran t1's file would otherwise skip this one.
ALTER TABLE `trace_log` ADD COLUMN `created_by` text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_trace_tenant_session` ON `trace_log` (`tenant_id`,`session_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_trace_owned_session` ON `trace_log` (`tenant_id`,`session_id`) WHERE created_by IS NOT NULL;
