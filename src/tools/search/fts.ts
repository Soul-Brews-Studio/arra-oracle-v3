import { currentTenantId } from '@/middleware/tenant.ts';
import { spaceSql } from '@/middleware/space-id.ts';
import { FTS_MATCH_CONTENT } from '@/search/fts-lookup.ts';
import { attachSupersedeStatus } from '@/search/supersede-status.ts';
import type { ToolContext } from '../types.ts';
import { normalizeFtsScore } from './helpers.ts';
import type { FtsResult, FtsRow } from './types.ts';
import { legacyFilters, type SearchFilters } from '@/search/filters.ts';
import { filterSql } from '@/search/filters-sql.ts';
import { thaiPhraseFirst } from '@/search/thai-phrase-first.ts';
import { carryPhraseMark } from '@/search/thai-word-hits.ts';

function parseConcepts(value: string | null): string[] {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function searchFts(
  ctx: ToolContext,
  safeQuery: string,
  scope: string | SearchFilters,
  limit: number,
  project: string | null,
  tiers: readonly string[] | null = null,
  question = '', // what safeQuery was built from: one Thai run puts the notes that hold it first
): FtsRow[] {
  // `scope`: the old arguments (a type key or 'all', with `project`), or the parsed filters (type, project, org, tag).
  const filters = typeof scope === 'string' ? legacyFilters(scope, project) : scope;
  // One tenant per search: without a tenant, default only (other oracles hosted here are not mixed in).
  const tenantId = currentTenantId() ?? 'default';
  const filtered = filterSql(filters, 'd');
  // The space's rows in any case an earlier build stored its id in (#3388); a row with no tenant is the default space's.
  const space = spaceSql('d.tenant_id', tenantId);
  const tenantFilter = tenantId === 'default' ? `AND (d.tenant_id IS NULL OR ${space.sql})` : `AND ${space.sql}`;
  // Named tiers filter inside the query: filtering after LIMIT lets a big tier (learning) fill the pool, so a peer
  // searching the shared tiers got 0 of 7,827 matches on m5 (2026-12-08).
  const tierFilter = tiers?.length ? `AND d.tier IN (${tiers.map(() => '?').join(',')})` : '';
  const params = [...(tiers?.length ? tiers : []), ...filtered.params, ...space.params];

  const stmt = ctx.sqlite.prepare(`
    SELECT f.id, ${FTS_MATCH_CONTENT} AS content, d.type, d.source_file, d.concepts, rank
    FROM oracle_fts f
    JOIN oracle_documents d ON f.id = d.id
    WHERE oracle_fts MATCH ? ${tierFilter} ${filtered.sql} ${tenantFilter}
    ORDER BY rank
    LIMIT ?
  `);
  return thaiPhraseFirst(question, safeQuery, limit, 0, 'rank', (match, depth) => stmt.all(match, ...params, depth) as FtsRow[]);
}

export function mapFtsResults(rows: FtsRow[]): FtsResult[] {
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    content: row.content.substring(0, 500),
    source_file: row.source_file,
    concepts: parseConcepts(row.concepts),
    score: normalizeFtsScore(row.rank),
    source: 'fts' as const,
    ...carryPhraseMark(row, normalizeFtsScore),
  }));
}

export function enrichSupersedeFlags(ctx: ToolContext, results: Array<Record<string, unknown>>): void {
  attachSupersedeStatus(ctx.sqlite, results);
}
