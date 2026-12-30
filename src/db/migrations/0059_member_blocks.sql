-- "Connect my AI" (src/connect/blocks.ts): an admin's revoke of another person blocks that login in that company space, so pressing
-- Connect again (or using an invite) is refused until an admin unblocks it. One row per (tenant_id, login); `unblocked_at` set = not blocked.
-- A table of its own, not a column on member_tokens: the block is about the person in a space, not one token row.
-- Additive only: one new table and its index, nothing existing changes. Hand-written like 0058 (no meta snapshot since 0030).
CREATE TABLE IF NOT EXISTS `member_blocks` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text DEFAULT 'default' NOT NULL,
	`login` text NOT NULL,
	`blocked_at` integer NOT NULL,
	`blocked_by` text DEFAULT '' NOT NULL,
	`unblocked_at` integer,
	`unblocked_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_member_blocks_login` ON `member_blocks` (`tenant_id`,`login`);
