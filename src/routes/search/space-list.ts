/**
 * GET /api/list?space=<space> (the Feed with a Space picked): one page of the space's own documents.
 *
 * The page used to be cut from a window of the whole list (`limit * 4 + offset` rows from offset 0, filtered to the
 * space afterwards) and `total` was the count inside that window. A space whose notes sat further down the whole list
 * came back short, its total stopped at the window, and the Feed's "Load more" disappeared early; past offset 80 the
 * window was over handleList's 100-row clamp and fell back to 10 rows. Now the space is a WHERE clause, so LIMIT/OFFSET
 * and the count run over the space alone (the same rule as sourceOf: an origin starting "hub:" is that hub, anything
 * else is self).
 */
import { excludeClause } from './list-types.ts';
import { sqlite } from '@/db/index.ts';
import { readTenantId } from '@/middleware/tenant.ts';
import { spaceSql } from '@/middleware/space-id.ts';
import { BI_TEMPORAL_JOIN, BI_TEMPORAL_WHERE, biTemporalParams } from '@/search/bitemporal.ts';
import { withFtsContent } from '@/search/list-content.ts';
import { parseConcepts } from '@/search/query.ts';
import { isoTimestamp } from '@/search/timestamp.ts';
import type { SearchResponse } from '@/server/types.ts';
import { SELF } from '@/arra/status.ts';
import type { Space } from '@/arra/space.ts';
import { openRows } from '@/indexer/closed-notes.ts';

type Row = Record<string, any> & { id: string };

/** The WHERE clause (on alias d) and its parameters for one space. */
export function spaceClause(space: Space): { sql: string; params: string[] } {
  if (space === SELF) return { sql: "(d.origin IS NULL OR d.origin NOT LIKE 'hub:%')", params: [] };
  return { sql: 'd.origin = ?', params: [space] };
}

export function handleSpaceList(space: Space, type = 'all', limit = 10, offset = 0, groupByFile = true, asOfMs?: number, exclude: string[] = []): SearchResponse {
  const tenantId = readTenantId();
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (type !== 'all') { where.push('d.type = ?'); params.push(type); }
  const out = excludeClause(exclude);
  if (out.sql) { where.push(out.sql); params.push(...out.params); }
  if (tenantId) { const own = spaceSql('d.tenant_id', tenantId); where.push(own.sql); params.push(...own.params); }
  const inSpace = spaceClause(space);
  where.push(inSpace.sql);
  params.push(...inSpace.params);
  if (asOfMs) { where.push(BI_TEMPORAL_WHERE); params.push(...biTemporalParams(asOfMs)); }
  const join = asOfMs ? BI_TEMPORAL_JOIN : '';
  const filter = `WHERE ${where.map((clause) => `(${clause})`).join(' AND ')}${openRows(sqlite)}`;
  const temporalSelect = asOfMs ? ', d.valid_time, COALESCE(s.valid_time, d.superseded_at) as valid_until' : '';

  const countExpr = groupByFile ? 'count(distinct d.source_file)' : 'count(*)';
  const count = sqlite.prepare(`SELECT ${countExpr} as total FROM oracle_documents d ${join} ${filter}`).get(...params) as { total: number } | null;
  const indexedAt = groupByFile ? 'MAX(d.indexed_at)' : 'd.indexed_at';
  const rows = withFtsContent(sqlite, sqlite.prepare(`
    SELECT d.id, d.type, d.source_file, d.concepts, d.project, ${indexedAt} as indexed_at${temporalSelect}
    FROM oracle_documents d
    ${join}
    ${filter}
    ${groupByFile ? 'GROUP BY d.source_file' : ''}
    ORDER BY indexed_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset) as Row[]) as Row[];

  return {
    results: rows.map((row) => ({
      id: row.id,
      type: row.type,
      content: row.content || '',
      source_file: row.source_file,
      concepts: parseConcepts(row.concepts),
      project: row.project,
      indexed_at: row.indexed_at,
      ...(asOfMs ? { valid_time: isoTimestamp(row.valid_time), valid_until: isoTimestamp(row.valid_until) } : {}),
    })),
    total: Number(count?.total ?? 0),
    offset,
    limit,
  };
}
