import type { Database } from 'bun:sqlite';
import { sqlite as defaultSqlite } from '../db/index.ts';
import { currentTenantId } from '../middleware/tenant.ts';
import { span } from '../telemetry/otel.ts';

export type EntityCoverageStats = {
  docsIndexed: number;
  docsWithEntities: number;
  docsMissingEntities: number;
  ratio: number;
  checkedAt: string;
  tenantId?: string;
  error?: string;
};

type CountRow = { count: number };

export function readEntityCoverageStats(
  sqlite: Database = defaultSqlite,
  tenantId = currentTenantId(),
): EntityCoverageStats {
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
  const where = tenantId ? 'WHERE d.tenant_id = ?' : '';
  return count(sqlite, `
    SELECT COUNT(*) AS count
    FROM oracle_fts_content f JOIN oracle_documents d ON d.id = f.c0
    ${where}`, tenantId ? [tenantId] : []);
}

function linkedCount(sqlite: Database, tenantId?: string): number {
  const where = tenantId ? 'WHERE d.tenant_id = ? AND' : 'WHERE';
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

/**
 * The same numbers, remembered for a minute per tenant, and never recounted inside a request once known.
 * /api/health reads coverage on every call; counting runs synchronously on the one server thread, so a
 * recount in the request held every request with it (2.3 s on 2026-11-30; 17.7 s cold on the 248k-doc test
 * hub, found with ORACLE_OTEL=1). Now: the first read counts; a stale entry is returned as is and recounted
 * after the response, once per tenant at a time. Coverage moves slowly; a minute-old number is fine.
 * The backfill worker keeps calling readEntityCoverageStats directly: it needs the live numbers.
 */
const COVERAGE_TTL_MS = Number(process.env.ORACLE_ENTITY_COVERAGE_TTL_MS ?? 60_000);
const coverageCache = new Map<string, { at: number; value: EntityCoverageStats; refreshing?: boolean }>();
export function cachedEntityCoverageStats(tenantId = currentTenantId(), now = Date.now()): EntityCoverageStats {
  const key = tenantId ?? '';
  const hit = coverageCache.get(key);
  if (!hit) {
    const value = readEntityCoverageStats(defaultSqlite, tenantId);
    coverageCache.set(key, { at: now, value });
    return value;
  }
  if (now - hit.at >= COVERAGE_TTL_MS && !hit.refreshing) {
    hit.refreshing = true;
    setTimeout(() => span('entityCoverage.refresh', () => coverageCache.set(key, { at: Date.now(), value: readEntityCoverageStats(defaultSqlite, tenantId) }), { tenant: key }), 0);
  }
  return hit.value;
}
