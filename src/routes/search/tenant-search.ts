import { normalizeFtsScore } from '@/tools/search/helpers.ts';
import { excludeClause } from './list-types.ts';
import { sqlite } from '@/db/index.ts';
import { currentTenantId, readTenantId } from '@/middleware/tenant.ts';
import { spaceSql } from '@/middleware/space-id.ts';
import { BI_TEMPORAL_JOIN, BI_TEMPORAL_WHERE, biTemporalParams } from '@/search/bitemporal.ts';
import { isoTimestamp } from '@/search/timestamp.ts';
import { logDocumentAccess } from '@/server/logging.ts';
import type { SearchResponse } from '@/server/types.ts';
import { buildTenantFtsQuery, parseConcepts } from '@/search/query.ts';
import { FTS_BY_ID, FTS_MATCH_CONTENT } from '@/search/fts-lookup.ts';
import { countFtsMatches } from '@/search/fts-count.ts';
import { KEYWORD_COUNT, type Counted } from '@/search/keyword-count.ts';
import { withFtsContent } from '@/search/list-content.ts';
import { span } from '@/telemetry/otel.ts';
import { legacyFilters, type SearchFilters } from '@/search/filters.ts';
import { filterSql } from '@/search/filters-sql.ts';
import { openRows } from '@/indexer/closed-notes.ts';

type SearchRouteResponse = SearchResponse & Counted & { mode: string; warning?: string; vectorAvailable: boolean };
type ListRow = Record<string, any>;
// Same normalizer as MCP and the default search: the strongest bm25 match scores highest (was inverted).
const normalizeRank = normalizeFtsScore;

function runFtsGet<T>(stmt: { get: (...args: any[]) => T }, args: unknown[]): T | null {
  try { return stmt.get(...args); } catch { return null; }
}

function runFtsAll<T>(stmt: { all: (...args: any[]) => T[] }, args: unknown[]): T[] {
  try { return stmt.all(...args); } catch { return []; }
}

function randomOffset(total: number): number {
  return Math.floor(Math.random() * total);
}

function handleTenantSearchUntraced(query: string, type = 'all', limit = 10, offset = 0, asOfMs?: number, filters?: SearchFilters): SearchRouteResponse | null {
  const tenantId = currentTenantId();
  if (!tenantId) return null;

  const safeQuery = buildTenantFtsQuery(query);
  if (!safeQuery) return { results: [], total: 0, limit, offset, query, mode: 'fts', vectorAvailable: false };

  // type, project(s), org and tag, the same clauses as the default search (src/search/filters-sql.ts)
  const scoped = filterSql(filters ?? legacyFilters(type), 'd');
  const typeClause = `${scoped.sql}${openRows(sqlite)}`;
  const temporalJoin = asOfMs ? BI_TEMPORAL_JOIN : '';
  const temporalClause = asOfMs ? `AND ${BI_TEMPORAL_WHERE}` : '';
  const temporalSelect = asOfMs ? ', d.valid_time, COALESCE(s.valid_time, d.superseded_at) as valid_until' : '';
  const temporalParams = asOfMs ? biTemporalParams(asOfMs) : [];
  const space = spaceSql('d.tenant_id', tenantId); // the canonical id, plus spellings an earlier build stored (#3388)
  const params = [safeQuery, ...scoped.params, ...space.params, ...temporalParams];
  // Counted up to FTS_COUNT_CAP through the FTS rowid: the uncapped join read every matching row's text (fts-count.ts).
  const count = countFtsMatches(sqlite, safeQuery, `1=1 ${typeClause} AND ${space.sql} ${temporalClause}`, params.slice(1), runFtsGet, temporalJoin);
  const rows = runFtsAll(sqlite.prepare(`
    SELECT f.id, ${FTS_MATCH_CONTENT} AS content, d.type, d.source_file, d.concepts, d.project${temporalSelect}, rank as score
    FROM oracle_fts f
    JOIN oracle_documents d ON f.id = d.id
    ${temporalJoin}
    WHERE oracle_fts MATCH ? ${typeClause} AND ${space.sql} ${temporalClause}
    ORDER BY rank
    LIMIT ? OFFSET ?
  `), [...params, limit, offset]) as ListRow[];

  rows.forEach((row) => logDocumentAccess(row.id, 'search', row.project));

  return {
    results: rows.map((row) => ({
      id: row.id,
      type: row.type,
      content: row.content,
      source_file: row.source_file,
      concepts: parseConcepts(row.concepts),
      project: row.project,
      ...(asOfMs ? { valid_time: isoTimestamp(row.valid_time), valid_until: isoTimestamp(row.valid_until) } : {}),
      source: 'fts' as const,
      score: normalizeRank(row.score),
    })),
    total: count?.total ?? 0,
    [KEYWORD_COUNT]: count ? {
      ...count,
      within: (sql, more, join = '') => countFtsMatches(sqlite, safeQuery, `1=1 ${typeClause} AND ${space.sql} ${temporalClause} AND ${sql}`, [...params.slice(1), ...more], runFtsGet, `${temporalJoin} ${join}`),
    } : undefined,
    offset,
    limit,
    query,
    mode: 'fts',
    vectorAvailable: false,
    warning: 'Tenant-scoped HTTP search uses SQLite/FTS isolation for this request',
  };
}

// No tenant header = the default tenant (#3313); null only inside an all-spaces read, which all-spaces.ts answers.
export function handleTenantList(type = 'all', limit = 10, offset = 0, groupByFile = true, asOfMs?: number, exclude: string[] = []): SearchResponse | null {
  const tenantId = readTenantId();
  if (!tenantId) return null;

  const out = excludeClause(exclude);
  const typeClause = `${type === 'all' ? '' : 'AND d.type = ?'} ${out.sql ? `AND ${out.sql}` : ''}${openRows(sqlite)}`;
  const temporalJoin = asOfMs ? BI_TEMPORAL_JOIN : '';
  const temporalClause = asOfMs ? `AND ${BI_TEMPORAL_WHERE}` : '';
  const temporalSelect = asOfMs ? ', d.valid_time, COALESCE(s.valid_time, d.superseded_at) as valid_until' : '';
  const temporalParams = asOfMs ? biTemporalParams(asOfMs) : [];
  const space = spaceSql('d.tenant_id', tenantId);
  const params = [...(type === 'all' ? [] : [type]), ...out.params, ...space.params, ...temporalParams];
  const countExpr = groupByFile ? 'count(distinct d.source_file)' : 'count(*)';
  const count = sqlite.prepare(`
    SELECT ${countExpr} as total
    FROM oracle_documents d
    ${temporalJoin}
    WHERE 1=1 ${typeClause} AND ${space.sql} ${temporalClause}
  `).get(...params) as { total: number };

  const indexedAt = groupByFile ? 'MAX(d.indexed_at)' : 'd.indexed_at';
  const groupSql = groupByFile ? 'GROUP BY d.source_file' : '';
  // The page is picked from oracle_documents alone; its text is read for these ids only (list-content.ts).
  const rows = withFtsContent(sqlite, sqlite.prepare(`
    SELECT d.id, d.type, d.source_file, d.concepts, d.project, ${indexedAt} as indexed_at${temporalSelect}
    FROM oracle_documents d
    ${temporalJoin}
    WHERE 1=1 ${typeClause} AND ${space.sql} ${temporalClause}
    ${groupSql}
    ORDER BY indexed_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset) as Array<{ id: string }>) as unknown as ListRow[];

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
    total: count.total,
    offset,
    limit,
  };
}

export function handleTenantReflect(): Record<string, unknown> | null {
  const tenantId = currentTenantId();
  if (!tenantId) return null;

  const count = sqlite.prepare(`
    SELECT COUNT(*) as total
    FROM oracle_documents d
    WHERE d.tenant_id = ? AND d.type IN ('principle', 'learning')${openRows(sqlite)}
  `).get(tenantId) as { total: number } | undefined;
  const total = Number(count?.total ?? 0);
  if (total < 1) return { error: 'No documents found', fts_status: 'empty' };

  const row = sqlite.prepare(`
    SELECT d.id, d.type, d.source_file, d.concepts, f.content
    FROM oracle_documents d
    LEFT JOIN ${FTS_BY_ID} f ON d.id = f.id
    WHERE d.tenant_id = ? AND d.type IN ('principle', 'learning')${openRows(sqlite)}
    LIMIT 1 OFFSET ?
  `).get(tenantId, randomOffset(total)) as ListRow | undefined;

  if (!row) return { error: 'No documents found', fts_status: 'empty' };
  if (!row.content) {
    return {
      error: 'Document content not found in FTS index',
      id: row.id,
      type: row.type,
      source_file: row.source_file,
      concepts: parseConcepts(row.concepts),
      fts_status: 'missing',
    };
  }
  return {
    id: row.id,
    type: row.type,
    content: row.content,
    source_file: row.source_file,
    concepts: parseConcepts(row.concepts),
    fts_status: 'healthy',
  };
}

// Spans for ORACLE_OTEL=1 (src/telemetry/otel.ts); a no-op otherwise.
export function handleTenantSearch(...args: Parameters<typeof handleTenantSearchUntraced>): ReturnType<typeof handleTenantSearchUntraced> { return span('search.tenant', () => handleTenantSearchUntraced(...args)); }
