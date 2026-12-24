// The entity coverage counts on their own, with no server imports, so a worker thread can run them on its own
// read-only connection (src/search/entity-coverage-worker.ts).
import type { Database } from 'bun:sqlite';
import { openRows } from '@/indexer/closed-notes.ts';

export type EntityCoverageStats = {
  docsIndexed: number;
  docsWithEntities: number;
  docsMissingEntities: number;
  ratio: number;
  checkedAt: string;
  tenantId?: string;
  error?: string;
  /** The first count since start is still running on the count worker. */
  counting?: boolean;
};

type CountRow = { count: number };

export function countEntityCoverage(sqlite: Database, tenantId?: string): EntityCoverageStats {
  const checkedAt = new Date().toISOString();
  try {
    if (!tableExists(sqlite, 'oracle_documents') || !tableExists(sqlite, 'oracle_fts')) {
      return stats(0, 0, checkedAt, tenantId);
    }
    if (!tableExists(sqlite, 'oracle_entity_links')) {
      const indexed = indexedCount(sqlite, tenantId);
      return { ...stats(indexed, 0, checkedAt, tenantId), error: 'oracle_entity_links missing' };
    }
    return stats(indexedCount(sqlite, tenantId), linkedCount(sqlite, tenantId), checkedAt, tenantId);
  } catch (error) {
    return { ...stats(0, 0, checkedAt, tenantId), error: message(error) };
  }
}

// Both counts start from oracle_fts_content and join documents by primary key. They used to join documents onto
// FTS_BY_ID, a subquery that also selects every document's text, with COUNT(DISTINCT): on the 248k-document test
// hub that took 3.7 s + 7.2 s cold for one tenant. Now 0.25 s + 0.7 s (fts ids are unique: one row per document).
function indexedCount(sqlite: Database, tenantId?: string): number {
  const where = `WHERE ${tenantId ? 'd.tenant_id = ?' : '1=1'}${openRows(sqlite)}`;
  return count(sqlite, `
    SELECT COUNT(*) AS count
    FROM oracle_fts_content f JOIN oracle_documents d ON d.id = f.c0
    ${where}`, tenantId ? [tenantId] : []);
}

function linkedCount(sqlite: Database, tenantId?: string): number {
  const where = `WHERE ${tenantId ? 'd.tenant_id = ?' : '1=1'}${openRows(sqlite)} AND`;
  return count(sqlite, `
    SELECT COUNT(*) AS count
    FROM oracle_fts_content f JOIN oracle_documents d ON d.id = f.c0
    ${where} EXISTS (SELECT 1 FROM oracle_entity_links l WHERE l.tenant_id = d.tenant_id AND l.document_id = d.id)`,
    tenantId ? [tenantId] : []);
}

function stats(indexed: number, linked: number, checkedAt: string, tenantId?: string): EntityCoverageStats {
  const docsIndexed = Math.max(0, indexed);
  const docsWithEntities = Math.min(docsIndexed, Math.max(0, linked));
  const docsMissingEntities = Math.max(0, docsIndexed - docsWithEntities);
  return {
    docsIndexed,
    docsWithEntities,
    docsMissingEntities,
    ratio: docsIndexed === 0 ? 1 : round(docsWithEntities / docsIndexed),
    checkedAt,
    ...(tenantId ? { tenantId } : {}),
  };
}

function count(sqlite: Database, sql: string, params: string[]): number {
  return (sqlite.query<CountRow, string[]>(sql).get(...params)?.count ?? 0);
}

function tableExists(sqlite: Database, name: string): boolean {
  return Boolean(sqlite.query<CountRow, [string]>(
    "SELECT COUNT(*) AS count FROM sqlite_master WHERE name = ? LIMIT 1",
  ).get(name)?.count);
}

function round(value: number): number { return Number(value.toFixed(4)); }
function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }

