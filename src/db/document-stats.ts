// Document count and newest index time per tenant, with no server imports so the count worker can run it.
// id is the primary key, so COUNT(*) is the document count (COUNT(DISTINCT id) took 1.1-3.4 s cold on 248k docs).
import type { Database } from 'bun:sqlite';
import { NEWEST_INDEXED_SQL } from './document-inventory.ts';
import { openRows } from '@/indexer/closed-notes.ts';

export type DocumentStats = { docs?: number; lastIndexed?: string };

export function countDocumentStats(sqlite: Database, tenantId?: string): DocumentStats {
  const where = `WHERE ${tenantId ? 'tenant_id = ?' : '1=1'}${openRows(sqlite, 'oracle_documents')}`;
  const args = tenantId ? [tenantId] : [];
  const docs = sqlite.query<{ docs: number }, string[]>(`SELECT COUNT(*) AS docs FROM oracle_documents ${where}`).get(...args)?.docs ?? 0;
  // Read from idx_documents_tenant_indexed, never by walking every row (src/db/document-inventory.ts).
  const newest = tenantId ? NEWEST_INDEXED_SQL.tenant : NEWEST_INDEXED_SQL.all;
  const lastIndexed = sqlite.query<{ last: string | null }, string[]>(newest).get(...args)?.last;
  return { docs, ...(lastIndexed && { lastIndexed }) };
}
