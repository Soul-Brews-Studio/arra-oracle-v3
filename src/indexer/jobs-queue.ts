/**
 * Reading the job queue: the listing and counts the indexer daemon's control API gave (`GET /jobs`, `GET /health`),
 * and the text a job is embedded from. Plain SQL on bun:sqlite, as the old daemon routes ran it. `jobs.ts` keeps the
 * writes (enqueue, claim, done, error, prune); `host.indexing` (src/plugins/sdk/indexing.ts) calls both.
 */
import type { Database } from 'bun:sqlite';
import { jobFilter } from './jobs-shown.ts';
import { FTS_CONTENT_BY_ID } from '../search/fts-lookup.ts';

export interface IndexingJobRow {
  id: string;
  doc_id: string;
  model_key: string;
  collection: string;
  status: string;
  attempts: number;
  created_at: number;
  claimed_at: number | null;
  finished_at: number | null;
  error: string | null;
}

export interface JobFilter { status?: string; modelKey?: string; limit: number; /** The space asked for: only jobs of its notes. */ space?: string }

/** Newest first, optionally one status and one model: the rows `GET /jobs` answered, of the notes the caller may see (jobs-shown.ts). */
export function listJobs(conn: Database, { status, modelKey, limit, space }: JobFilter): IndexingJobRow[] {
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (status) { where.push('status = ?'); params.push(status); }
  if (modelKey) { where.push('model_key = ?'); params.push(modelKey); }
  const shown = jobFilter(conn, space);
  const statement = conn.prepare<IndexingJobRow, Array<string | number>>(
    `SELECT id, doc_id, model_key, collection, status, attempts, created_at, claimed_at, finished_at, error
     FROM indexing_jobs ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT ?`,
  );
  try {
    if (!shown) return statement.all(...params, limit);
    const rows: IndexingJobRow[] = [];
    if (limit > 0) for (const row of statement.iterate(...params, -1)) if (shown(row.doc_id) && rows.push(row) >= limit) break; // what is left out does not use up the limit
    return rows;
  } finally { statement.finalize(); }
}

/**
 * Pending plus claimed jobs per model_key (models with none are absent): `queue_depth` of `GET /health`. Only those two
 * statuses are read, so it uses the partial index and never walks the finished rows.
 */
export function queueDepth(conn: Database, modelKey?: string): Record<string, number> {
  const rows = conn.query<{ model_key: string; n: number }, string[]>(
    `SELECT model_key, COUNT(*) AS n FROM indexing_jobs WHERE status IN ('pending', 'claimed')${modelKey ? ' AND model_key = ?' : ''} GROUP BY model_key ORDER BY model_key`,
  ).all(...(modelKey ? [modelKey] : []));
  return Object.fromEntries(rows.map((row) => [row.model_key, row.n]));
}

/** The document's own text (the unsegmented original by index, see fts-lookup.ts), or null when it is gone. */
export function jobDocText(conn: Database, docId: string): string | null {
  const row = conn.prepare(FTS_CONTENT_BY_ID).get(docId) as { content: string } | null;
  return row?.content ?? null;
}
