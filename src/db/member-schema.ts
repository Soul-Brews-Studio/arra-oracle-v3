import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * "Connect my AI" (migration 0058, src/connect/): one MCP token PER PERSON. The token is shown once and only its sha256 is kept.
 * `tenant_id` is the company space the token is pinned to; `scope` is 'read' (the default) or 'write'.
 */
export const memberTokens = sqliteTable('member_tokens', {
  id: text('id').primaryKey(),
  tokenHash: text('token_hash').notNull(),
  login: text('login').notNull(),
  displayName: text('display_name').notNull().default(''),
  tenantId: text('tenant_id').notNull().default('default'),
  scope: text('scope').notNull().default('read'),
  createdAt: integer('created_at').notNull(),
  lastUsedAt: integer('last_used_at'),
  revokedAt: integer('revoked_at'),
  createdBy: text('created_by').notNull().default(''),
}, (table) => [
  uniqueIndex('idx_member_tokens_hash').on(table.tokenHash),
  index('idx_member_tokens_login').on(table.tenantId, table.login),
]);

/** A one-time invite link for a person the Tailscale headers do not reach (a node shared in from another tailnet). */
export const memberInvites = sqliteTable('member_invites', {
  id: text('id').primaryKey(),
  codeHash: text('code_hash').notNull(),
  tenantId: text('tenant_id').notNull().default('default'),
  scope: text('scope').notNull().default('read'),
  createdBy: text('created_by').notNull().default(''),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  usedAt: integer('used_at'),
  usedBy: text('used_by'),
}, (table) => [uniqueIndex('idx_member_invites_hash').on(table.codeHash)]);
