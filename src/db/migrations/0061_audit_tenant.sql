-- #3388: audit_log.tenant_id, the space a write was made in, so GET /api/audit shows a caller their own space only.
-- NULL = every row from before this migration (the space was never recorded): no read shows those (none can be told from a private space's).
-- Additive only, hand-written like 0056/0059/0060 (no meta snapshot).
ALTER TABLE `audit_log` ADD COLUMN `tenant_id` text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_audit_log_tenant` ON `audit_log` (`tenant_id`,`id`);
