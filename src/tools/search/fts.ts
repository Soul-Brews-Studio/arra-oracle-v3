import { currentTenantId } from '@/middleware/tenant.ts';
import { FTS_MATCH_CONTENT } from '@/search/fts-lookup.ts';
import { attachSupersedeStatus } from '@/search/supersede-status.ts';
import type { ToolContext } from '../types.ts';
import { normalizeFtsScore } from './helpers.ts';
import type { FtsResult, FtsRow } from './types.ts';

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
  type: string,
  limit: number,
  project: string | null,
  tiers: readonly string[] | null = null,
): FtsRow[] {
  // One tenant per search: without a tenant, default only (other oracles hosted here are not mixed in).
  const tenantId = currentTenantId() ?? 'default';
  const projectFilter = project ? 'AND (d.project = ? OR d.project IS NULL)' : '';
  const tenantFilter = "AND COALESCE(d.tenant_id, 'default') = ?";
  const typeFilter = type === 'all' ? '' : 'AND d.type = ?';
  // Named tiers filter inside the query: filtering after LIMIT lets a big tier (learning) fill the pool, so a peer
  // searching the shared tiers got 0 of 7,827 matches on m5 (2026-12-08).
  const tierFilter = tiers?.length ? `AND d.tier IN (${tiers.map(() => '?').join(',')})` : '';
  const params = [
    safeQuery,
    ...(type === 'all' ? [] : [type]),
    ...(tiers?.length ? tiers : []),
    ...(project ? [project] : []),
    tenantId,
    limit,
  ];

  return ctx.sqlite.prepare(`
    SELECT f.id, ${FTS_MATCH_CONTENT} AS content, d.type, d.source_file, d.concepts, rank
    FROM oracle_fts f
    JOIN oracle_documents d ON f.id = d.id
    WHERE oracle_fts MATCH ? ${typeFilter} ${tierFilter} ${projectFilter} ${tenantFilter}
    ORDER BY rank
    LIMIT ?
  `).all(...params) as FtsRow[];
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
  }));
}

export function enrichSupersedeFlags(ctx: ToolContext, results: Array<Record<string, unknown>>): void {
  attachSupersedeStatus(ctx.sqlite, results);
}
