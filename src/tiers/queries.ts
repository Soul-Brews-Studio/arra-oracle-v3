import type { Database } from 'bun:sqlite';
import { tenantSql } from '@/middleware/tenant.ts';
import { chainToCurrent, titleOf, type ChainLink } from './chain.ts';
import { openRows } from '@/indexer/closed-notes.ts';

export interface TierCounts { counts: Record<string, number>; superseded: number }

export interface TierDoc {
  id: string; source_file: string; title: string; preview: string; chunks: number; created_at: number; tier: string;
  /** Superseded view only: the lineage this note belongs to, oldest -> newest, last link = the current note's predecessor. */
  chain?: ChainLink[];
  /** Archive tab only: when the note was archived (ms) and the tier it left. */
  archived_at?: number | null;
  previous_tier?: string | null;
}

/** Rows per tier, and the Superseded view. Counts rows (chunks included): one index-only pass over idx_documents_tier. */
export function tierCounts(sqlite: Database, listedKeys: string[]): TierCounts {
  const { clause: space, params } = tenantSql('d'), clause = `${space}${openRows(sqlite)}`;
  const counts: Record<string, number> = Object.fromEntries(listedKeys.map((k) => [k, 0]));
  const rows = sqlite.query(`SELECT d.tier AS tier, COUNT(*) AS n FROM oracle_documents d WHERE 1=1 ${clause} GROUP BY d.tier`).all(...params) as Array<{ tier: string; n: number }>;
  for (const r of rows) counts[r.tier] = r.n;
  const sup = sqlite.query(`SELECT COUNT(*) AS n FROM oracle_documents d INDEXED BY idx_superseded WHERE d.superseded_by IS NOT NULL ${clause}`).get(...params) as { n: number };
  return { counts, superseded: sup.n };
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function titleAndPreview(content: string | null | undefined, sourceFile: string): { title: string; preview: string } {
  const body = (content ?? '').replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n?/, '').trim();
  const lines = body.split('\n').map((l) => l.trim()).filter(Boolean);
  const first = (lines[0] ?? '').replace(/^#+\s*/, '');
  const fallback = sourceFile.split('/').pop()?.replace(/\.md$/i, '') ?? sourceFile;
  return { title: clip(first || fallback, 120), preview: clip(lines.slice(first ? 1 : 0).join(' '), 240) };
}

export const DOC_SORTS = ['newest', 'oldest', 'title', 'relevance'] as const;
export type DocSort = (typeof DOC_SORTS)[number];

// file name without folder, for sort by title and for matching q against the name
const BASENAME = `replace(d.source_file, rtrim(d.source_file, replace(d.source_file, '/', '')), '')`;
const ORDER: Record<Exclude<DocSort, 'relevance'>, string> = {
  newest: 'MIN(d.created_at) DESC, d.source_file',
  oldest: 'MIN(d.created_at) ASC, d.source_file',
  title: `${BASENAME} COLLATE NOCASE ASC, d.source_file`,
};

export interface DocsPage { docs: TierDoc[]; total: number }

/**
 * One row per source_file for a tier (`superseded` = the view over superseded_by), chunks collapsed.
 * `sort`: newest (default), oldest, title (by file name: titles live in the FTS text, not in a column), relevance
 * (with q: files whose NAME matches q first, then newest; without q it is newest). Rows of the superseded view carry
 * their `chain`.
 */
export function tierDocs(sqlite: Database, key: string, opts: { limit: number; offset: number; q?: string; sort?: DocSort }): DocsPage {
  const { clause: space, params } = tenantSql('d'), clause = `${space}${openRows(sqlite)}`;
  const isView = key === 'superseded';
  // tier tabs read the covering index (migration 0054): COUNT DISTINCT and GROUP BY source_file never touch the table
  const from = `oracle_documents d INDEXED BY ${isView ? 'idx_superseded' : 'idx_documents_tier_source'}`;
  const scope = `${isView ? 'd.superseded_by IS NOT NULL' : 'd.tier = ?'} ${clause}`;
  const scopeParams = isView ? params : [key, ...params];
  const q = opts.q?.trim() ?? '';
  const like = q ? `AND d.source_file LIKE ? ESCAPE '\\'` : '';
  const escaped = q.replace(/[\\%_]/g, '\\$&');
  const likeParams = q ? [`%${escaped}%`] : [];

  let order = ORDER[opts.sort === 'oldest' || opts.sort === 'title' ? opts.sort : 'newest'];
  const orderParams: string[] = [];
  if (opts.sort === 'relevance' && q) {
    order = `(CASE WHEN ${BASENAME} LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END), ${ORDER.newest}`;
    orderParams.push(`%${escaped}%`);
  }

  const total = (sqlite.query(`SELECT COUNT(DISTINCT d.source_file) AS n FROM ${from} WHERE ${scope} ${like}`).get(...scopeParams, ...likeParams) as { n: number }).n;
  const files = sqlite.query(
    `SELECT d.source_file AS source_file, MIN(d.id) AS id, COUNT(*) AS chunks, MIN(d.created_at) AS created_at, MAX(d.tier) AS tier, MAX(d.archived_at) AS archived_at, MAX(d.previous_tier) AS previous_tier
     FROM ${from} WHERE ${scope} ${like}
     GROUP BY d.source_file ORDER BY ${order} LIMIT ? OFFSET ?`,
  ).all(...scopeParams, ...likeParams, ...orderParams, opts.limit, opts.offset) as Array<Omit<TierDoc, 'title' | 'preview'>>;
  for (const f of files) if (key !== 'archive') { delete f.archived_at; delete f.previous_tier; }

  const ids = files.map((f) => f.id);
  const texts = new Map<string, string>();
  if (ids.length) {
    const rows = sqlite.query(
      `SELECT c0 AS id, COALESCE((SELECT o.content FROM oracle_document_content o WHERE o.id = c0), c1) AS content FROM oracle_fts_content WHERE c0 IN (${ids.map(() => '?').join(',')})`,
    ).all(...ids) as Array<{ id: string; content: string }>;
    for (const r of rows) texts.set(r.id, r.content);
  }
  return {
    total,
    docs: files.map((f) => ({ ...f, ...titleAndPreview(texts.get(f.id), f.source_file), ...(isView ? { chain: chainToCurrent(sqlite, f.id) } : {}) })),
  };
}

export { titleOf };
