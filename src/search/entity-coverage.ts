import type { Database } from 'bun:sqlite';
import { sqlite as defaultSqlite } from '../db/index.ts';
import { currentTenantId } from '../middleware/tenant.ts';
import { span } from '../telemetry/otel.ts';
import { countEntityCoverage, type EntityCoverageStats } from './entity-coverage-count.ts';
import { backgroundCached, countOnWorker } from '../db/background-count.ts';

export type { EntityCoverageStats };

export function readEntityCoverageStats(sqlite: Database = defaultSqlite, tenantId = currentTenantId()): EntityCoverageStats {
  return countEntityCoverage(sqlite, tenantId);
}

/**
 * The same numbers, remembered for a minute per tenant, and never counted on the server thread: /api/health
 * reads coverage on every call, and counting held every request with it (2.3 s on 2026-11-30; 15-17 s cold on
 * the 248k-doc test hub, found with ORACLE_OTEL=1). A stale entry is returned as is and recounted on the count
 * worker; before the first count finishes the answer says `counting`. See src/db/background-count.ts.
 * The backfill worker keeps calling readEntityCoverageStats directly: it needs the live numbers.
 */
const COVERAGE_TTL_MS = Number(process.env.ORACLE_ENTITY_COVERAGE_TTL_MS ?? 60_000);
const coverageCache = new Map<string, { at: number; value: EntityCoverageStats; refreshing?: boolean }>();
export function cachedEntityCoverageStats(tenantId = currentTenantId(), now = Date.now()): EntityCoverageStats {
  return backgroundCached({
    cache: coverageCache, key: tenantId ?? '', ttlMs: COVERAGE_TTL_MS, now, sqlite: defaultSqlite,
    pending: { docsIndexed: 0, docsWithEntities: 0, docsMissingEntities: 0, ratio: 1, checkedAt: new Date(now).toISOString(), counting: true, ...(tenantId ? { tenantId } : {}) },
    countHere: () => readEntityCoverageStats(defaultSqlite, tenantId),
    countThere: () => countOnWorker<EntityCoverageStats>('entityCoverage', defaultSqlite, tenantId),
    wrap: (run) => span('entityCoverage.refresh', run, { tenant: tenantId ?? '' }),
  });
}
