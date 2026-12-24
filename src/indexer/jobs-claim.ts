/**
 * Claiming jobs from `indexing_jobs` (#3181). Split from jobs.ts (250-line rule); jobs.ts re-exports all of it.
 *
 * Every SELECT below carries ONE literal `status = '<x>'` term so SQLite can use the partial index made for that
 * status (schema.ts: idx_indexing_jobs_next / _claimed / _error) and read it already ordered by created_at. The
 * old single query OR-ed the three cases, which no index could serve: `SCAN indexing_jobs` + a temp B-tree over
 * 953k rows, 0.33-0.83 s per claim. A `status IN ('pending','claimed')` term is no cure for the claim: with ANALYZE
 * stats SQLite turns the IN into a two-value seek and sorts every matching row. tests/unit/indexer/jobs-plan.test.ts
 * runs EXPLAIN QUERY PLAN over every statement here.
 *
 * One UPDATE … WHERE id IN (SELECT … LIMIT n) … RETURNING claims n jobs at once; SQLite runs it as one write, so a
 * job is never handed to two claimers.
 */
import type Database from 'bun:sqlite';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { EnqueuedJob } from './jobs.ts';
import { privateDocIds, rowlessIds } from './private-docs.ts';

/** Lease length: a `claimed` job older than this is assumed orphaned (worker died). */
export const LEASE_MS = 10 * 60_000;
/** Retry delay after the Nth failed attempt = BACKOFF_BASE_MS * 2^(N-1), capped. */
export const BACKOFF_BASE_MS = 30_000;
export const BACKOFF_MAX_MS = 60 * 60_000;
/** After this many attempts an `error` row is final (dead) and never re-claimed. */
export const MAX_ATTEMPTS = 5;
/** Error string written by the CLI cancel path (arra-indexer.ts); such rows are never retried. */
export const CANCELLED = 'cancelled by CLI';
/** Why a private space's job ended. It is written with the attempts used up, so no claim takes the row again whatever is written over the text later. */
export const PRIVATE_NOTE_JOB = 'private space: keyword search only, no vector';
/** Why the job of a note with no row ended, while any space is private: its id may be a private note's, so it is not handed out. */
export const GONE_NOTE_JOB = 'gone: the note is no longer there';

export interface ClaimedJob extends EnqueuedJob {
  /** Lease token — pass back to markJobDone/markJobError so a stale worker can't overwrite. */
  claimedAt: number;
  attempts: number;
}

type Conn = Database | BunSQLiteDatabase<Record<string, unknown>> | { $client: Database };

function raw(conn: Conn): Database {
  return '$client' in conn ? (conn as { $client: Database }).$client : (conn as Database);
}

/** Dead-sweep: a claim whose lease ran out on its last attempt can never be re-claimed; close it as an error. */
export const SWEEP_SQL = `UPDATE indexing_jobs SET status = 'error', error = 'lease expired on the last attempt', finished_at = ?
  WHERE status = 'claimed' AND model_key = ? AND claimed_at <= ? AND attempts >= ${MAX_ATTEMPTS}`;

// Each branch is its own subquery: a compound SELECT term cannot carry ORDER BY/LIMIT itself.
const PENDING = `SELECT id, created_at FROM (SELECT id, created_at FROM indexing_jobs
    WHERE status = 'pending' AND model_key = ? ORDER BY created_at LIMIT ?)`;
const EXPIRED = `SELECT id, created_at FROM (SELECT id, created_at FROM indexing_jobs
    WHERE status = 'claimed' AND model_key = ? AND claimed_at <= ? AND attempts < ${MAX_ATTEMPTS} ORDER BY created_at LIMIT ?)`;
const RETRYABLE = `SELECT id, created_at FROM (SELECT id, created_at FROM indexing_jobs
    WHERE status = 'error' AND model_key = ? AND attempts >= 1 AND attempts < ${MAX_ATTEMPTS}
      AND coalesce(error, '') <> ?
      AND finished_at + min(${BACKOFF_BASE_MS} * (1 << (attempts - 1)), ${BACKOFF_MAX_MS}) <= ?
    ORDER BY created_at LIMIT ?)`;

/** The claim: oldest first across the three runnable kinds. Placeholders in order: see claimArgs. */
export const CLAIM_SQL = `UPDATE indexing_jobs SET status = 'claimed', claimed_at = ?, attempts = attempts + 1
  WHERE id IN (SELECT id FROM (${PENDING} UNION ALL ${EXPIRED} UNION ALL ${RETRYABLE}) ORDER BY created_at LIMIT ?)
  RETURNING id, doc_id, model_key, collection, claimed_at, attempts, created_at`;

export function sweepArgs(modelKey: string, now: number, leaseMs: number): [number, string, number] {
  return [now, modelKey, now - leaseMs];
}

export function claimArgs(modelKey: string, n: number, now: number, leaseMs: number): Array<string | number> {
  return [now, modelKey, n, modelKey, now - leaseMs, n, modelKey, CANCELLED, now, n, n];
}

interface ClaimRow {
  id: string; doc_id: string; model_key: string; collection: string;
  claimed_at: number; attempts: number; created_at: number;
}

/**
 * Atomically claim up to `n` runnable jobs of one model, oldest first. Runnable =
 *   - `pending`, or
 *   - `claimed` whose lease expired (worker crashed) and attempts < MAX, or
 *   - `error` whose backoff elapsed and attempts < MAX (not CLI-cancelled).
 * ponytail: no schema change for the lease — lease = claimed_at, backoff clock = finished_at.
 * `leaseMs` (default LEASE_MS) is how long a claim lasts before another worker may take the job over.
 */
export function claimJobs(
  conn: Conn,
  modelKey: string,
  n: number,
  now: number = Date.now(),
  leaseMs: number = LEASE_MS,
): ClaimedJob[] {
  if (!Number.isInteger(n) || n < 1) return [];
  const db = raw(conn);
  const claim = (limit: number) => db.query<ClaimRow, Array<string | number>>(CLAIM_SQL).all(...claimArgs(modelKey, limit, now, leaseMs));
  // One transaction: when nobody can say whose the notes are (the lookup fails), the call throws and no job was claimed, swept or ended.
  const kept = db.transaction(() => {
    db.query(SWEEP_SQL).run(...sweepArgs(modelKey, now, leaseMs));
    const rows = claim(n);
    const first = dropPrivateJobs(db, rows, now);
    // The backstop ended some: claim once more so public jobs are not delayed a poll interval (#3383).
    if (first.length < rows.length && rows.length === n) first.push(...dropPrivateJobs(db, claim(n - first.length), now));
    return first;
  })();
  return kept
    .sort((a, b) => a.created_at - b.created_at)
    .map((row) => ({
      id: row.id, docId: row.doc_id, modelKey: row.model_key, collection: row.collection,
      claimedAt: row.claimed_at, attempts: row.attempts,
    }));
}

/** Backstop (#3383): a job for a private document (queued before the space was private, or by a path that forgot) is ended with the reason, not handed out. So is, while any space is private, the job of a note with no row. */
function dropPrivateJobs(db: Database, rows: ClaimRow[], now: number): ClaimRow[] {
  if (rows.length === 0) return rows;
  const hidden = privateDocIds(db, rows.map((r) => r.doc_id));
  const gone = rowlessIds(db, rows.map((r) => r.doc_id));
  if (hidden.size === 0 && gone.size === 0) return rows;
  const cancel = db.query("UPDATE indexing_jobs SET status = 'error', error = ?, finished_at = ?, attempts = ? WHERE id = ?");
  const kept: ClaimRow[] = [];
  for (const row of rows) {
    const why = hidden.has(row.doc_id) ? PRIVATE_NOTE_JOB : gone.has(row.doc_id) ? GONE_NOTE_JOB : undefined;
    if (why) cancel.run(why, now, MAX_ATTEMPTS, row.id); else kept.push(row);
  }
  return kept;
}

/** One job: `claimJobs` with n = 1. Returns null when nothing is runnable for that model. */
export function claimNextJob(
  conn: Conn,
  modelKey: string,
  now: number = Date.now(),
  leaseMs: number = LEASE_MS,
): ClaimedJob | null {
  return claimJobs(conn, modelKey, 1, now, leaseMs)[0] ?? null;
}
