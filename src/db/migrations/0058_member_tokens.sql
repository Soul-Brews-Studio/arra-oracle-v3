-- "Connect my AI" (src/connect/, src/routes/connect/): one MCP token per person, and one-time invite links.
-- member_tokens keeps only the sha256 of a token (shown once, never stored); `scope` is 'read' (default) or 'write'; the token is pinned to
-- `tenant_id`. member_invites is a one-time code for a person the Tailscale identity headers do not reach (default life 7 days).
-- Additive only: two new tables and their indexes, nothing existing changes.
-- Hand-written like 0045/0050/0053/0054/0055/0057: the journal tail has no meta snapshot since 0030.
CREATE TABLE IF NOT EXISTS `member_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`login` text NOT NULL,
	`display_name` text DEFAULT '' NOT NULL,
	`tenant_id` text DEFAULT 'default' NOT NULL,
	`scope` text DEFAULT 'read' NOT NULL,
	`created_at` integer NOT NULL,
	`last_used_at` integer,
	`revoked_at` integer,
	`created_by` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_member_tokens_hash` ON `member_tokens` (`token_hash`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_member_tokens_login` ON `member_tokens` (`tenant_id`,`login`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `member_invites` (
	`id` text PRIMARY KEY NOT NULL,
	`code_hash` text NOT NULL,
	`tenant_id` text DEFAULT 'default' NOT NULL,
	`scope` text DEFAULT 'read' NOT NULL,
	`created_by` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`used_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_member_invites_hash` ON `member_invites` (`code_hash`);
