/**
 * Reading the job queue: the listing and counts the indexer daemon's control API gave (`GET /jobs`, `GET /health`),
 * and the text a job is embedded from. Plain SQL on bun:sqlite, as the old daemon routes ran it. `jobs.ts` keeps the
 * writes (enqueue, claim, done, error, prune); `host.indexing` (src/plugins/sdk/indexing.ts) calls both.
 */
import type { Database } from 'bun:sqlite';
import { FTS_CONTENT_BY_ID } from '../search/fts-lookup.ts';
import { PRIVATE_NOTE_JOB } from './jobs-claim.ts';
import { privateDocIds } from './private-docs.ts';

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

export interface JobFilter { status?: string; modelKey?: string; limit: number }

/** Newest first, optionally one status and one model: the rows `GET /jobs` answered. */
export function listJobs(conn: Database, { status, modelKey, limit }: JobFilter): IndexingJobRow[] {
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (status) { where.push('status = ?'); params.push(status); }
  if (modelKey) { where.push('model_key = ?'); params.push(modelKey); }
  params.push(limit);
  return conn.query<IndexingJobRow, Array<string | number>>(
    `SELECT id, doc_id, model_key, collection, status, attempts, created_at, claimed_at, finished_at, error
     FROM indexing_jobs ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT ?`,
  ).all(...params);
}

/** The rows as a plugin may show them: a job of a private space's note keeps its place and its state, not the note's id or an error that may repeat it. */
export function withoutPrivateNotes(conn: Database, rows: IndexingJobRow[]): IndexingJobRow[] {
  const hidden = privateDocIds(conn, rows.map((row) => row.doc_id));
  return hidden.size === 0 ? rows : rows.map((row) => (hidden.has(row.doc_id) ? { ...row, doc_id: '(private)', error: row.error && PRIVATE_NOTE_JOB } : row));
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
