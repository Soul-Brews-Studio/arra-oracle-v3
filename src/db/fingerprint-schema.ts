import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { oracleDocuments } from './schema.ts';
/**
 * The fingerprint of each document's normalised stored text (migration 0057, src/indexer/duplicate-marks.ts): how a copy of a
 * note in another vault is recognised. Written with the document; a row goes when its document does.
 */
export const oracleTextFingerprint = sqliteTable('oracle_text_fingerprint', {
  docId: text('doc_id').primaryKey().references(() => oracleDocuments.id, { onDelete: 'cascade' }),
  tenantId: text('tenant_id').default('default').notNull(),
  fingerprint: text('fingerprint').notNull(),
  chars: integer('chars').notNull(),
}, (table) => [index('idx_text_fingerprint_lookup').on(table.tenantId, table.fingerprint)]);
