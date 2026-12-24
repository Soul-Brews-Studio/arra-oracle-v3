// The document totals that GET /api/stats and the dashboard summary show. No server imports, so the count worker can
// run them: every query here walks every document of a tenant, or of the whole index. On a 524k-document index they
// held the one server thread for 0.3-1.5 s per call warm and far longer cold (max(indexed_at) with no tenant is a full
// table scan: 8.5 s cold, 2026-12-07). The server reads them through src/db/cached-inventory.ts, never directly.
import type { Database } from 'bun:sqlite';
import { openRows } from '@/indexer/closed-notes.ts';

export interface DocumentInventory {
  total: number;
  byType: Record<string, number>;
  lastIndexed: number | null;
  /** Documents that have an FTS row; null when the FTS table could not be read, and ftsError says why. */
  ftsIndexed: number | null;
  ftsError?: string;
}

export interface SpaceCounts { total: number; total_docs: number; by_type: Record<string, number> }

export function countDocumentInventory(db: Database, tenantId?: string): DocumentInventory {
  const where = `WHERE ${tenantId ? 'tenant_id = ?' : '1=1'}${openRows(db, 'oracle_documents')}`;
  const args = tenantId ? [tenantId] : [];
  const rows = db.query<{ type: string; n: number }, string[]>(
    `SELECT type, COUNT(*) AS n FROM oracle_documents ${where} GROUP BY type`,
  ).all(...args);
  const lastIndexed = newestIndexedAt(db, tenantId);
  let ftsIndexed: number | null = null;
  let ftsError: string | undefined;
  try {
    ftsIndexed = countFtsIndexed(db, tenantId);
  } catch (error) {
    ftsError = error instanceof Error ? error.message : String(error);
  }
  return {
    total: rows.reduce((sum, row) => sum + row.n, 0),
    byType: Object.fromEntries(rows.map((row) => [row.type, row.n])),
    lastIndexed,
    ftsIndexed,
    ...(ftsError !== undefined && { ftsError }),
  };
}

// A tenant's newest time is one seek on idx_documents_tenant_indexed (migration 0046). Across tenants, the largest
// per-tenant maximum reads that index alone; a bare MAX(indexed_at) read every row (8.5 s cold on 524k documents).
export const NEWEST_INDEXED_SQL = {
  tenant: 'SELECT MAX(indexed_at) AS last FROM oracle_documents WHERE tenant_id = ?',
  all: 'SELECT MAX(last) AS last FROM (SELECT MAX(indexed_at) AS last FROM oracle_documents GROUP BY tenant_id)',
} as const;

export function newestIndexedAt(db: Database, tenantId?: string): number | null {
  if (tenantId) return db.query<{ last: number | null }, [string]>(NEWEST_INDEXED_SQL.tenant).get(tenantId)?.last ?? null;
  return db.query<{ last: number | null }, []>(NEWEST_INDEXED_SQL.all).get()?.last ?? null;
}

// No tenant: the FTS shadow table's row count, read from its c0 index. A tenant: walk its documents by index and
// probe the FTS id index (migration 0042). Never scan oracle_fts itself: that reads every document's text.
function countFtsIndexed(db: Database, tenantId?: string): number {
  if (!tenantId) return db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM oracle_fts_content').get()?.n ?? 0;
  return db.query<{ n: number }, [string]>(`
    SELECT COUNT(*) AS n FROM oracle_documents d
    WHERE d.tenant_id = ? AND EXISTS (SELECT 1 FROM oracle_fts_content c WHERE c.c0 = d.id)${openRows(db)}
  `).get(tenantId)?.n ?? 0;
}

// Both read idx_documents_live_tenant_origin_type alone (migration 0047). Before it, the per-source count found the rows
// by index and then read every document row for its origin: 11.3 s cold on 524k documents, 0.3 s warm (2026-12-07).
export const sourceCountsSql = (open = '') => `SELECT CASE WHEN origin LIKE 'hub:%' THEN origin ELSE 'self' END AS source, COUNT(*) AS n
  FROM oracle_documents WHERE superseded_by IS NULL AND tenant_id = ?${open} GROUP BY source ORDER BY source`;

export function spaceCountsSql(space: string, open = '', oneTenant = true): string {
  const source = space === 'self' ? "(origin IS NULL OR origin NOT LIKE 'hub:%')" : 'origin = ?';
  return `SELECT type, COUNT(*) AS n FROM oracle_documents WHERE superseded_by IS NULL${oneTenant ? ' AND tenant_id = ?' : ''} AND ${source}${open} GROUP BY +type`; // the +: an index in the order of the types would read every row for its origin
}

/** Live documents per source for one tenant: `self`, or the `hub:<name>` origin they were synced from. */
export function countDocsBySource(db: Database, tenantId: string): Record<string, number> {
  // tenant_id is NOT NULL (migration 0022), so a plain = can use the index; COALESCE could not.
  const rows = db.query<{ source: string; n: number }, [string]>(sourceCountsSql(openRows(db, 'oracle_documents'))).all(tenantId);
  return Object.fromEntries(rows.map((row) => [row.source, row.n]));
}

/** Live documents per type in one Studio space, of one tenant or (without one) of the whole index: `self` is everything not from a hub, `hub:<name>` that hub's. */
export function countSpace(db: Database, space: string, tenantId?: string): SpaceCounts {
  const args = [...(tenantId ? [tenantId] : []), ...(space === 'self' ? [] : [space])];
  const rows = db.query<{ type: string; n: number }, string[]>(spaceCountsSql(space, openRows(db, 'oracle_documents'), !!tenantId)).all(...args);
  const total = rows.reduce((sum, row) => sum + row.n, 0);
  return { total, total_docs: total, by_type: Object.fromEntries(rows.map((row) => [row.type, row.n])) };
}

/** Distinct files per type (a type's count above is chunks: one file is many rows). 0.6 s on 530k documents, so it
 *  runs on the worker's count lane (the scan lane holds the 56 s concept scan after a restart) (src/db/cached-inventory.ts filesByType). Nat 2026-12-07: "learning 400k vs retro
 *  33k" was 56,200 files vs 2,151. */
export function countFilesByType(db: Database, tenantId?: string): Record<string, number> {
  // Per tenant, each on idx_documents_tenant_type_active_updated (0.6 s on 530k). Without a tenant the same GROUP BY
  // had no index to use and took 15 s; across tenants the counts are summed (a file in two tenants counts twice).
  const tenants = tenantId ? [tenantId]
    : db.query<{ t: string }, []>('SELECT DISTINCT tenant_id AS t FROM oracle_documents').all().map((row) => row.t);
  const out: Record<string, number> = {};
  const perTenant = db.query<{ type: string; n: number }, [string]>(
    `SELECT type, COUNT(DISTINCT source_file) AS n FROM oracle_documents WHERE tenant_id = ?${openRows(db, 'oracle_documents')} GROUP BY type`,
  );
  for (const t of tenants) for (const row of perTenant.all(t)) out[row.type] = (out[row.type] ?? 0) + row.n;
  return out;
}
