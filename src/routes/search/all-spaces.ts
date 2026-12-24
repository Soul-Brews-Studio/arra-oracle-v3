/**
 * The reads behind Studio's "Everything" (#3299): GET /api/list and GET /api/search across every tenant, once the gate
 * (src/middleware/all-spaces.ts) let an `X-Oracle-Tenant: *` request through. Every row says which tenant it came from.
 *
 * Every tenant lives in the one oracle_documents table (tenant_id column), so both reads are one SQL query with no
 * tenant clause, not a fan-out: the Feed's paging is a plain LIMIT/OFFSET over one ordering, newest first, ties broken
 * by tenant and file, so a page never repeats or skips a note. Grouping is per (tenant, file): two spaces that hold the
 * same path are two notes, as the Space picker counts them.
 *
 * Search is keyword (FTS) only. Vector stores are per tenant (tenantDataPath), many tenants have none, and cosine
 * scores from different stores and models do not rank against each other or against bm25. So a hybrid or vector
 * request is answered by FTS over every space and says so (`mode: 'fts'`, `requestedMode`, a warning).
 */
import { sqlite } from '@/db/index.ts';
import { notPrivateSql } from '@/middleware/private-spaces.ts';
import { BI_TEMPORAL_JOIN, BI_TEMPORAL_WHERE, biTemporalParams } from '@/search/bitemporal.ts';
import { countFtsMatches } from '@/search/fts-count.ts';
import { KEYWORD_COUNT, type Counted } from '@/search/keyword-count.ts';
import { FTS_MATCH_CONTENT } from '@/search/fts-lookup.ts';
import { legacyFilters, type SearchFilters } from '@/search/filters.ts';
import { filterSql } from '@/search/filters-sql.ts';
import { withFtsContent } from '@/search/list-content.ts';
import { buildTenantFtsQuery, parseConcepts } from '@/search/query.ts';
import { isoTimestamp } from '@/search/timestamp.ts';
import { normalizeFtsScore } from '@/tools/search/helpers.ts';
import type { SearchResponse } from '@/server/types.ts';
import type { Space } from '@/arra/space.ts';
import { spaceClause } from './space-list.ts';
import { excludeClause } from './list-types.ts';
import { openRows } from '@/indexer/closed-notes.ts';

type Row = Record<string, any> & { id: string };
export type AllSpacesSearchResponse = SearchResponse & Counted & { mode: 'fts'; requestedMode: string; vectorAvailable: false; warning?: string; allSpaces: true };

function temporal(asOfMs?: number) {
  return {
    join: asOfMs ? BI_TEMPORAL_JOIN : '',
    select: asOfMs ? ', d.valid_time, COALESCE(s.valid_time, d.superseded_at) as valid_until' : '',
    params: asOfMs ? biTemporalParams(asOfMs) : [],
  };
}

function validity(row: Row, asOfMs?: number) {
  return asOfMs ? { valid_time: isoTimestamp(row.valid_time), valid_until: isoTimestamp(row.valid_until) } : {};
}

/** One page of every space's notes, newest first; `total` counts every (tenant, file) or every document. */
export function handleAllSpacesList(type = 'all', limit = 10, offset = 0, groupByFile = true, asOfMs?: number, space?: Space | null, exclude: string[] = []): SearchResponse & { allSpaces: true } {
  const where: string[] = ['1=1'];
  const params: Array<string | number> = [];
  if (type !== 'all') { where.push('d.type = ?'); params.push(type); }
  const hidden = notPrivateSql('d'); // a private space is outside every all-spaces read (#3374)
  if (hidden.clause) { where.push(hidden.clause.replace(/^AND /, '')); params.push(...hidden.params); }
  const out = excludeClause(exclude);
  if (out.sql) { where.push(out.sql); params.push(...out.params); }
  if (space) { const inSpace = spaceClause(space); where.push(inSpace.sql); params.push(...inSpace.params); }
  const time = temporal(asOfMs);
  if (asOfMs) { where.push(BI_TEMPORAL_WHERE); params.push(...time.params); }
  const filter = `WHERE ${where.map((clause) => `(${clause})`).join(' AND ')}${openRows(sqlite)}`;
  const group = groupByFile ? 'GROUP BY d.tenant_id, d.source_file' : '';

  const count = sqlite.prepare(`SELECT COUNT(*) AS total FROM (SELECT 1 FROM oracle_documents d ${time.join} ${filter} ${group})`)
    .get(...params) as { total: number } | null;
  const indexedAt = groupByFile ? 'MAX(d.indexed_at)' : 'd.indexed_at';
  const rows = withFtsContent(sqlite, sqlite.prepare(`
    SELECT d.id, d.tenant_id, d.type, d.source_file, d.concepts, d.project, ${indexedAt} AS indexed_at${time.select}
    FROM oracle_documents d
    ${time.join}
    ${filter}
    ${group}
    ORDER BY indexed_at DESC, d.tenant_id, d.source_file, d.id
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset) as Row[]) as Row[];

  return {
    results: rows.map((row) => ({
      id: row.id,
      tenant: row.tenant_id,
      type: row.type,
      content: row.content || '',
      source_file: row.source_file,
      concepts: parseConcepts(row.concepts),
      project: row.project,
      indexed_at: row.indexed_at,
      ...validity(row, asOfMs),
    })) as SearchResponse['results'],
    total: Number(count?.total ?? 0),
    offset,
    limit,
    allSpaces: true,
  };
}

function safeAll(sql: string, args: unknown[]): Row[] {
  try { return sqlite.prepare(sql).all(...(args as any[])) as Row[]; } catch { return []; }
}

/** Keyword search over every space: the same filters as one tenant's search (tenant-search.ts), with no tenant clause. */
export function handleAllSpacesSearch(query: string, requestedMode: string, type = 'all', limit = 10, offset = 0, asOfMs?: number, filters?: SearchFilters): AllSpacesSearchResponse {
  const warning = requestedMode === 'fts' ? undefined
    : `All spaces: answered by keyword (FTS) search across every space; ${requestedMode} search needs one space's vector store, so pick a space for it.`;
  const base = { query, mode: 'fts' as const, requestedMode, vectorAvailable: false as const, allSpaces: true as const, ...(warning ? { warning } : {}) };
  const safeQuery = buildTenantFtsQuery(query);
  if (!safeQuery) return { results: [], total: 0, limit, offset, ...base };

  const filtered = filterSql(filters ?? legacyFilters(type), 'd'), scoped = { ...filtered, sql: `${filtered.sql}${openRows(sqlite)}` };
  const hidden = notPrivateSql('d'); // a private space is outside every all-spaces read (#3374)
  const time = temporal(asOfMs);
  const temporalClause = asOfMs ? `AND ${BI_TEMPORAL_WHERE}` : '';
  const params = [safeQuery, ...scoped.params, ...hidden.params, ...time.params];
  const countWith = (sql = '1=1', more: unknown[] = [], join = '') => {
    try { return countFtsMatches(sqlite, safeQuery, `1=1 ${scoped.sql} ${hidden.clause} ${temporalClause} AND ${sql}`, [...params.slice(1), ...more], undefined, `${time.join} ${join}`); }
    catch { return { total: 0, capped: false }; }
  };
  const count = countWith();
  const rows = safeAll(`
    SELECT f.id, ${FTS_MATCH_CONTENT} AS content, d.tenant_id, d.type, d.source_file, d.concepts, d.project${time.select}, rank AS score
    FROM oracle_fts f
    JOIN oracle_documents d ON f.id = d.id
    ${time.join}
    WHERE oracle_fts MATCH ? ${scoped.sql} ${hidden.clause} ${temporalClause}
    ORDER BY rank, d.tenant_id, f.id
    LIMIT ? OFFSET ?
  `, [...params, limit, offset]);

  return {
    results: rows.map((row) => ({
      id: row.id,
      tenant: row.tenant_id,
      type: row.type,
      content: row.content,
      source_file: row.source_file,
      concepts: parseConcepts(row.concepts),
      project: row.project,
      ...validity(row, asOfMs),
      source: 'fts' as const,
      score: normalizeFtsScore(row.score),
    })) as SearchResponse['results'],
    total: count.total,
    [KEYWORD_COUNT]: { ...count, within: countWith },
    ...(count.capped ? { totalCapped: true } : {}),
    limit,
    offset,
    ...base,
  };
}
