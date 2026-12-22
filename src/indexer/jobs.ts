/**
 * Indexer job-queue helpers — M1 of the indexer-CLI design.
 *
 * Synchronous Drizzle operations against the `indexing_jobs` table. No
 * embedding, no Ollama, no LanceDB. Just queue plumbing — the daemon
 * (M2) is what does the actual work.
 *
 * Plug-and-play invariants:
 *   - One row per (doc_id, model_key) — adding a model adds queue entries,
 *     never touches oracle_documents or other models' collections
 *   - claimJobs() is atomic: one UPDATE...RETURNING over a SELECT...LIMIT n (see jobs-claim.ts)
 *   - markJobError() preserves the row (no destruction); attempts increments
 *
 * Design rationale: ψ/lab/indexer-cli/DESIGN.md in arra-mcp-installation-guide-oracle
 */

import type Database from 'bun:sqlite';
import { and, asc, count, eq, lt } from 'drizzle-orm';
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import * as schema from '../db/schema.ts';
import { indexingJobs } from '../db/schema.ts';
import { privateDocIds } from './private-docs.ts';
import { privateSpaces } from '../middleware/private-spaces.ts';

export interface EnqueueOptions {
  docId: string;
  /** If omitted → enqueue for ALL models in the registry (typical oracle_learn case). */
  modelKey?: string;
  /** Registry of model_key → collection. Caller passes this in (no global state). */
  models: Record<string, { collection: string }>;
}

export interface EnqueuedJob {
  id: string;
  docId: string;
  modelKey: string;
  collection: string;
}

const RANDOM_SUFFIX_LENGTH = 6;
type JobsDb = Database | BunSQLiteDatabase<typeof schema>;

let jobCounter = 0;

/**
 * "idx-<ms>-<modelKey>-<rand><n>" — short, sortable. The per-process counter `n` keeps ids apart inside one
 * batch insert, where a primary-key clash would abort the whole transaction.
 */
export function jobId(modelKey: string): string {
  const safe = modelKey.replace(/[^a-z0-9]/gi, '');
  const rand = Math.random().toString(36).slice(2, 2 + RANDOM_SUFFIX_LENGTH);
  return `idx-${Date.now()}-${safe}-${rand}${(jobCounter++).toString(36)}`;
}

function asDrizzle(conn: JobsDb): BunSQLiteDatabase<typeof schema> {
  if ('select' in conn && typeof conn.select === 'function') {
    return conn as BunSQLiteDatabase<typeof schema>;
  }
  return drizzle(conn as Database, { schema });
}

/** True when the document (or the document an entity id points at) lives in a private space. One lookup, and only when a space is private. */
export function isPrivateDoc(conn: JobsDb, docId: string): boolean {
  if (privateSpaces().size === 0) return false;
  const sqlite = ('$client' in conn ? (conn as { $client: Database }).$client : conn) as Database;
  try { return privateDocIds(sqlite, [docId]).size > 0; } catch { return false; } // no documents table: nothing to look up
}

/**
 * Insert one or more job rows. Returns the rows that were inserted.
 *
 * For unset `modelKey`, inserts one row per entry in `models`. For a specified
 * `modelKey` not in `models`, returns [] (nothing to enqueue — caller's choice
 * to fail loudly or silently).
 */
export function enqueueIndexJob(conn: JobsDb, opts: EnqueueOptions): EnqueuedJob[] {
  const targets: Array<{ key: string; collection: string }> = opts.modelKey
    ? opts.models[opts.modelKey]
      ? [{ key: opts.modelKey, collection: opts.models[opts.modelKey].collection }]
      : []
    : Object.entries(opts.models).map(([key, { collection }]) => ({ key, collection }));

  if (targets.length === 0) return [];
  if (isPrivateDoc(conn, opts.docId)) return []; // a private space is keyword-only (#3383): its text never reaches the shared store

  const db = asDrizzle(conn);

  const out: EnqueuedJob[] = [];
  for (const { key, collection } of targets) {
    const id = jobId(key);
    db.insert(indexingJobs).values({
      id,
      docId: opts.docId,
      modelKey: key,
      collection,
      status: 'pending',
      attempts: 0,
    }).run();
    out.push({ id, docId: opts.docId, modelKey: key, collection });
  }
  return out;
}

// Claiming (lease, backoff, dead-sweep, batch claim) lives in jobs-claim.ts; every caller keeps importing it from here.
export { LEASE_MS, BACKOFF_BASE_MS, BACKOFF_MAX_MS, MAX_ATTEMPTS, claimJobs, claimNextJob } from './jobs-claim.ts';
export type { ClaimedJob } from './jobs-claim.ts';

/** Returns false when the lease was lost (another worker re-claimed) — the write is skipped. */
export function markJobDone(conn: JobsDb, id: string, claimedAt?: number): boolean {
  return finish(conn, id, claimedAt, { status: 'done', error: null });
}

/** A finished job is kept this long for `arra-indexer jobs`, then removed (nothing deleted done rows before). */
export const DONE_KEEP_MS = 7 * 24 * 60 * 60_000;

/** Delete `done` jobs that finished more than `keepMs` ago; returns how many went. Called by the daemon hourly. */
export function pruneFinishedJobs(conn: JobsDb, now = Date.now(), keepMs = DONE_KEEP_MS): number {
  const gone = asDrizzle(conn).delete(indexingJobs)
    .where(and(eq(indexingJobs.status, 'done'), lt(indexingJobs.finishedAt, now - keepMs)))
    .returning({ id: indexingJobs.id }).all();
  return gone.length;
}

/**
 * Preserve the row, store the error. Retry is implicit: claimNextJob picks it up
 * again after backoff until attempts hits MAX_ATTEMPTS (then it's dead).
 */
export function markJobError(conn: JobsDb, id: string, error: string, claimedAt?: number): boolean {
  return finish(conn, id, claimedAt, { status: 'error', error });
}

function finish(
  conn: JobsDb,
  id: string,
  claimedAt: number | undefined,
  set: { status: string; error: string | null },
): boolean {
  const db = asDrizzle(conn);
  const guard = claimedAt === undefined
    ? eq(indexingJobs.id, id)
    : and(eq(indexingJobs.id, id), eq(indexingJobs.status, 'claimed'), eq(indexingJobs.claimedAt, claimedAt));
  return db.update(indexingJobs)
    .set({ ...set, finishedAt: Date.now() })
    .where(guard)
    .returning({ id: indexingJobs.id })
    .all().length > 0;
}

/** Reset a stuck `claimed` job back to `pending` — for daemon-crash recovery. */
export function reclaimStaleJob(conn: JobsDb, id: string): void {
  const db = asDrizzle(conn);
  db.update(indexingJobs)
    .set({ status: 'pending', claimedAt: null })
    .where(and(eq(indexingJobs.id, id), eq(indexingJobs.status, 'claimed')))
    .run();
}

export function jobsByStatus(
  conn: JobsDb,
  modelKey?: string,
): Array<{ status: string; model_key: string; count: number }> {
  const db = asDrizzle(conn);
  const where = modelKey ? eq(indexingJobs.modelKey, modelKey) : undefined;
  const rows = db.select({
    status: indexingJobs.status,
    modelKey: indexingJobs.modelKey,
    count: count(),
  })
    .from(indexingJobs)
    .where(where)
    .groupBy(indexingJobs.status, indexingJobs.modelKey)
    .orderBy(modelKey ? asc(indexingJobs.status) : asc(indexingJobs.modelKey), asc(indexingJobs.status))
    .all();

  return rows.map((row) => ({
    status: row.status,
    model_key: row.modelKey,
    count: row.count,
  }));
}
