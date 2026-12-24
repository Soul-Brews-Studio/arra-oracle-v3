import type { Database } from 'bun:sqlite';
import { readTenantId } from '../middleware/tenant.ts';
import { openRows } from '@/indexer/closed-notes.ts';

/**
 * Was what search returned actually used? Per tier, over the last `days`:
 * returned = distinct notes a search returned (search_log.results ids), used = of those, notes read
 * (document_access 'read') within `windowMs` after a search returned them. noise = returned - used.
 * Reads without a search before them count in `read` but not in `used` (opened by path, not found by search).
 * docs/memory-observability/SPEC.md. Counted in one tenant (#3316): the request's, no header = the default tenant;
 * `tenant` undefined (an all-spaces read) counts every tenant.
 */
export interface TierUsage { tier: string; returned: number; used: number; noise: number; read: number; used_ratio: number | null }
export interface UsageReport { days: number; window_minutes: number; searches: number; tiers: TierUsage[] }

export function tierUsage(sqlite: Database, days = 30, windowMs = 30 * 60_000, tenant = readTenantId()): UsageReport {
  const since = Date.now() - days * 86_400_000, t = tenant ?? null; // null = every tenant
  const searches = (sqlite.query('SELECT COUNT(*) AS n FROM search_log WHERE created_at >= ?1 AND (?2 IS NULL OR tenant_id = ?2)').get(since, t) as { n: number }).n;
  const rows = sqlite.query(`
    WITH ret AS (
      SELECT s.created_at AS t, json_extract(j.value, '$.id') AS id
      FROM search_log s, json_each(CASE WHEN json_valid(s.results) THEN s.results ELSE '[]' END) j
      WHERE s.created_at >= ?1 AND (?3 IS NULL OR s.tenant_id = ?3)
    ),
    rd AS (SELECT document_id AS id, created_at AS t FROM document_access WHERE access_type = 'read' AND created_at >= ?1 AND (?3 IS NULL OR tenant_id = ?3)),
    per_doc AS (
      SELECT ret.id AS id,
        MAX(EXISTS (SELECT 1 FROM rd WHERE rd.id = ret.id AND rd.t BETWEEN ret.t AND ret.t + ?2)) AS used
      FROM ret GROUP BY ret.id
    )
    SELECT d.tier AS tier, COUNT(*) AS returned, SUM(p.used) AS used,
      (SELECT COUNT(DISTINCT rd.id) FROM rd JOIN oracle_documents d2 ON d2.id = rd.id WHERE d2.tier = d.tier AND (?3 IS NULL OR d2.tenant_id = ?3)${openRows(sqlite, 'd2')}) AS read
    FROM per_doc p JOIN oracle_documents d ON d.id = p.id AND (?3 IS NULL OR d.tenant_id = ?3)${openRows(sqlite)}
    GROUP BY d.tier ORDER BY returned DESC`).all(since, windowMs, t) as Array<{ tier: string; returned: number; used: number; read: number }>;
  return {
    days, window_minutes: Math.round(windowMs / 60_000), searches,
    tiers: rows.map((r) => ({
      tier: r.tier, returned: r.returned, used: r.used ?? 0, noise: r.returned - (r.used ?? 0), read: r.read,
      used_ratio: r.returned ? Math.round(((r.used ?? 0) / r.returned) * 1000) / 1000 : null,
    })),
  };
}
