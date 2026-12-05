// Document count and newest index time per tenant, with no server imports so the count worker can run it.
// id is the primary key, so COUNT(*) is the document count (COUNT(DISTINCT id) took 1.1-3.4 s cold on 248k docs).
import type { Database } from 'bun:sqlite';

export type DocumentStats = { docs?: number; lastIndexed?: string };

export function countDocumentStats(sqlite: Database, tenantId?: string): DocumentStats {
  const where = tenantId ? 'WHERE tenant_id = ?' : '';
  const args = tenantId ? [tenantId] : [];
  const docs = sqlite.query<{ docs: number }, string[]>(`SELECT COUNT(*) AS docs FROM oracle_documents ${where}`).get(...args)?.docs ?? 0;
  const lastIndexed = sqlite.query<{ l: string | null }, string[]>(`SELECT MAX(indexed_at) AS l FROM oracle_documents ${where}`).get(...args)?.l;
  return { docs, ...(lastIndexed && { lastIndexed }) };
}
