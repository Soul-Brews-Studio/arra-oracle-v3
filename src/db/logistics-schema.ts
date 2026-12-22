import { sql } from 'drizzle-orm';
import { sqliteTable, text, integer, index, uniqueIndex, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

// ============================================================================
// Supersede Log (Issue #18) - Audit trail for "Nothing is Deleted"
// ============================================================================

// Tracks document supersessions even when original file is deleted.
// Separate from oracle_documents.superseded_by to preserve history.
export const supersedeLog = sqliteTable('supersede_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  oldPath: text('old_path').notNull(),
  oldId: text('old_id'),
  oldTitle: text('old_title'),
  oldType: text('old_type'),
  newPath: text('new_path'),
  newId: text('new_id'),
  newTitle: text('new_title'),
  reason: text('reason'),
  supersededAt: integer('superseded_at').notNull(),
  supersededBy: text('superseded_by'),
  project: text('project'),
}, (table) => [
  index('idx_supersede_old_path').on(table.oldPath),
  index('idx_supersede_new_path').on(table.newPath),
  index('idx_supersede_created').on(table.supersededAt),
  index('idx_supersede_project').on(table.project),
]);

// ============================================================================
// Activity Log - User activity tracking
// ============================================================================

export const activityLog = sqliteTable('activity_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  date: text('date').notNull(),
  timestamp: text('timestamp').notNull(),
  type: text('type').notNull(),
  path: text('path'),
  sizeBytes: integer('size_bytes'),
  project: text('project'),
  metadata: text('metadata', { mode: 'json' }),
  createdAt: text('created_at'),
}, (table) => [
  index('idx_activity_date').on(table.date),
  index('idx_activity_type').on(table.type),
  index('idx_activity_project').on(table.project),
]);

// ============================================================================
// Settings Table - Key-value store for configuration
// ============================================================================

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value'),
  updatedAt: integer('updated_at').notNull(),
});

// ============================================================================
// Menu Items Table — studio navigation, seeded from route detail.menu metadata
// ============================================================================

export const menuItems = sqliteTable('menu_items', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  tenantId: text('tenant_id').default('default').notNull(),
  path: text('path').notNull(),
  label: text('label').notNull(),
  groupKey: text('group_key').notNull(),
  parentId: integer('parent_id').references((): AnySQLiteColumn => menuItems.id, { onDelete: 'cascade' }),
  position: integer('position').notNull().default(999),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  access: text('access').notNull().default('public'),
  source: text('source').notNull(),
  icon: text('icon'),
  host: text('host'),
  hidden: integer('hidden', { mode: 'boolean' }).notNull().default(sql`0`), // migration 0009
  scope: text('scope').notNull().default('main'),
  query: text('query'),
  studio: text('studio'),
  touchedAt: integer('touched_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  deletedAt: integer('deleted_at', { mode: 'timestamp' }),
}, (table) => [
  index('idx_menu_tenant').on(table.tenantId),
  index('idx_menu_tenant_deleted_position').on(table.tenantId, table.deletedAt, table.position),
  index('idx_menu_parent').on(table.parentId, table.position),
  index('idx_menu_group').on(table.groupKey, table.position),
  index('idx_menu_deleted_at').on(table.deletedAt),
  index('idx_menu_path_studio').on(table.path, table.studio),
  // Migration 0014: one row per path and studio, a NULL studio included. SQLite refuses a table prefix here.
  // Two pieces on purpose: drizzle-kit 0.31 joins index columns with ',' and splits them on ',' again, so one
  // expression holding a comma comes back as two halves in backticks, which SQLite rejects. Keep the split.
  uniqueIndex('menu_items_path_studio_unique').on(table.path, sql`COALESCE(studio`, sql` '')`),
]);
