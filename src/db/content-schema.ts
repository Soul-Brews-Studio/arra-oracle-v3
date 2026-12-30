import { sqliteTable, text, integer, real, index, primaryKey } from 'drizzle-orm/sqlite-core';
import { oracleDocuments } from './schema.ts';
/**
 * A content type's OWN field values, one row per value (migration 0055): the projection of a note's frontmatter, rebuilt
 * when the note is indexed. Base provenance fields are columns of oracle_documents, not rows here.
 */
export const nodeField = sqliteTable('node_field', {
  tenantId: text('tenant_id').default('default').notNull(),
  nodeId: text('node_id').notNull().references(() => oracleDocuments.id, { onDelete: 'cascade' }),
  field: text('field').notNull(),
  delta: integer('delta').default(0).notNull(),
  valueText: text('value_text'),
  valueNum: real('value_num'),
}, (table) => [
  primaryKey({ columns: [table.nodeId, table.field, table.delta] }),
  index('idx_node_field_text').on(table.tenantId, table.field, table.valueText),
  index('idx_node_field_num').on(table.tenantId, table.field, table.valueNum),
]);
