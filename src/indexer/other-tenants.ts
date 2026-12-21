import type { Database } from 'bun:sqlite';

/** (Two range seeks on idx_documents_tenant: `<> ?` would walk the whole index.)
 *  Ids of every document that belongs to a space other than `tenantId`. An action run for one space must leave these
 *  alone: not delete their vectors, not replace the collection under them (#3374). Empty when there is no tenant column. */
export function otherTenantDocIds(sqlite: Database, tenantId: string): Set<string> {
  try {
    const rows = sqlite.prepare('SELECT id FROM oracle_documents WHERE tenant_id < ? OR tenant_id > ?').all(tenantId, tenantId) as Array<{ id: string }>;
    return new Set(rows.map((row) => row.id));
  } catch {
    return new Set();
  }
}

/** True when some other space holds a document. False when the column is missing (a database from before tenants). */
export function othersHaveDocs(sqlite: Database, tenantId: string): boolean {
  try {
    return sqlite.prepare('SELECT 1 FROM oracle_documents WHERE tenant_id < ? OR tenant_id > ? LIMIT 1').get(tenantId, tenantId) != null;
  } catch {
    return false;
  }
}
