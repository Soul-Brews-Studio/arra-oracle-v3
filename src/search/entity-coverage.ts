import type { Database } from 'bun:sqlite';
import { sqlite as defaultSqlite } from '../db/index.ts';
import { currentTenantId } from '../middleware/tenant.ts';
import { FTS_BY_ID } from './fts-lookup.ts';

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

function indexedCount(sqlite: Database, tenantId?: string): number {
  const where = tenantId ? 'WHERE d.tenant_id = ?' : '';
  return count(sqlite, `
    SELECT COUNT(DISTINCT d.id) AS count
    FROM oracle_documents d JOIN ${FTS_BY_ID} f ON f.id = d.id
    ${where}`, tenantId ? [tenantId] : []);
}

function linkedCount(sqlite: Database, tenantId?: string): number {
  const where = tenantId ? 'WHERE d.tenant_id = ?' : '';
  return count(sqlite, `
    SELECT COUNT(DISTINCT d.id) AS count
    FROM oracle_documents d
    JOIN ${FTS_BY_ID} f ON f.id = d.id
    JOIN oracle_entity_links l ON l.document_id = d.id AND l.tenant_id = d.tenant_id
    ${where}`, tenantId ? [tenantId] : []);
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
 * The same numbers, remembered for a minute per tenant. On a 328k-document hub the two counts take
 * ~1.8 s, and /api/health ran them on every call: health alone took 2.3 s, so the Studio's 5 s check
 * read a busy server as "not responding" (2026-11-30). Coverage moves slowly; a minute is fine.
 * The backfill worker keeps calling readEntityCoverageStats directly — it needs the live numbers.
 */
const COVERAGE_TTL_MS = Number(process.env.ORACLE_ENTITY_COVERAGE_TTL_MS ?? 60_000);
const coverageCache = new Map<string, { at: number; value: EntityCoverageStats }>();
export function cachedEntityCoverageStats(tenantId = currentTenantId(), now = Date.now()): EntityCoverageStats {
  const key = tenantId ?? '';
  const hit = coverageCache.get(key);
  if (hit && now - hit.at < COVERAGE_TTL_MS) return hit.value;
  const value = readEntityCoverageStats(defaultSqlite, tenantId);
  coverageCache.set(key, { at: now, value });
  return value;
}
