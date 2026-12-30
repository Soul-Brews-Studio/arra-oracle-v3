/**
 * Queueing vector jobs after a reindex: for each chunk and each ENABLED model, one pending job unless one is
 * already waiting (or, for a chunk whose text did not change, already finished).
 *
 * A run starts a queue once (`startVectorQueue`: the model list is read once and the table checked once) and
 * feeds it slices. A slice costs one SELECT of the existing job statuses and one transaction of multi-row
 * inserts, not a SELECT and a commit per (chunk, model).
 */
import type { Database } from 'bun:sqlite';
import { and, inArray, sql } from 'drizzle-orm';
import { indexingJobs } from '../db/schema.ts';
import { asOracleDb, type OracleDb, type OracleDbInput } from '../db/drizzle-input.ts';
import type { OracleDocument } from '../types.ts';
import { jobId } from './jobs.ts';
import { notEmbeddable, privateTenantWrite } from './private-docs.ts';

/** model_key to its collection. `enabled: false` means no new jobs (existing jobs are left alone). */
export type ModelRegistry = Record<string, { collection: string; enabled?: boolean }>;

export interface VectorQueueStats {
  queued: number;
  skipped: number;
  failed: number;
}

export interface VectorQueue {
  /** One slice of chunks. Never throws: a failure is counted in `failed`. */
  enqueue(documents: Array<Pick<OracleDocument, 'id'>>, changedIds: Set<string>): VectorQueueStats;
}

const ID_SLICE = 500;
const INSERT_ROWS = 500;
const NONE: VectorQueueStats = { queued: 0, skipped: 0, failed: 0 };

export function startVectorQueue(input: OracleDbInput, readModels: () => ModelRegistry): VectorQueue {
  const db = asOracleDb(input);
  let models: Array<{ key: string; collection: string }> | null = null;
  try {
    models = Object.entries(readModels())
      .filter(([, entry]) => entry.enabled !== false)
      .map(([key, entry]) => ({ key, collection: entry.collection }));
  } catch {
    models = null; // every slice then reports its chunks as failed; FTS stays current
  }
  const privateRun = privateTenantWrite(); // one run, one tenant: a private space is keyword-only, so every chunk is skipped (#3383)
  const tableReady = models !== null && models.length > 0 && hasIndexingJobsTable(db);

  return {
    enqueue(documents, changedIds) {
      if (models === null) return { ...NONE, failed: documents.length };
      const docIds = [...new Set(documents.map((doc) => doc.id))];
      if (docIds.length === 0 || models.length === 0) return { ...NONE };
      if (privateRun) return { ...NONE, skipped: docIds.length * models.length };
      if (!tableReady) return { ...NONE, failed: docIds.length * models.length };

      const stats: VectorQueueStats = { ...NONE };
      let rows: JobRow[];
      try {
        const known = existingStatuses(db, docIds);
        const theirs = notEmbeddable((db as unknown as { $client: Database }).$client, docIds); // the run's space is not the only word on it: the row's is
        rows = [];
        for (const docId of docIds) {
          if (theirs.has(docId)) { stats.skipped += models.length; continue; }
          const changed = changedIds.has(docId);
          for (const { key, collection } of models) {
            if (!needsVectorJob(known.get(`${docId}\u0000${key}`), changed)) { stats.skipped++; continue; }
            rows.push({ id: jobId(key), docId, modelKey: key, collection, status: 'pending', attempts: 0 });
          }
        }
      } catch {
        return { ...NONE, failed: docIds.length * models.length };
      }
      try {
        insertJobs(db, rows);
        stats.queued = rows.length;
      } catch {
        stats.failed = rows.length; // the transaction rolled back: the next run queues them again
      }
      return stats;
    },
  };
}

type JobRow = typeof indexingJobs.$inferInsert;

/** Statuses that matter for the decision, per `<doc>\0<model>`: one SELECT per 500 ids (idx_indexing_jobs_doc). */
function existingStatuses(db: OracleDb, docIds: string[]): Map<string, Set<string>> {
  const known = new Map<string, Set<string>>();
  for (let i = 0; i < docIds.length; i += ID_SLICE) {
    const rows = db.select({ docId: indexingJobs.docId, modelKey: indexingJobs.modelKey, status: indexingJobs.status })
      .from(indexingJobs)
      .where(and(
        inArray(indexingJobs.docId, docIds.slice(i, i + ID_SLICE)),
        inArray(indexingJobs.status, ['pending', 'claimed', 'done']),
      ))
      .all();
    for (const row of rows) {
      const key = `${row.docId}\u0000${row.modelKey}`;
      const set = known.get(key) ?? new Set<string>();
      set.add(row.status);
      known.set(key, set);
    }
  }
  return known;
}

/** A changed chunk needs a job unless one is waiting; an unchanged one only if it was never queued or finished. */
function needsVectorJob(statuses: Set<string> | undefined, changed: boolean): boolean {
  if (!statuses) return true;
  if (changed) return !statuses.has('pending');
  return !(statuses.has('pending') || statuses.has('claimed') || statuses.has('done'));
}

/** All of a slice's rows in one transaction (one commit), at most INSERT_ROWS per statement. */
function insertJobs(db: OracleDb, rows: JobRow[]): void {
  if (rows.length === 0) return;
  db.transaction((tx) => {
    for (let i = 0; i < rows.length; i += INSERT_ROWS) tx.insert(indexingJobs).values(rows.slice(i, i + INSERT_ROWS)).run();
  });
}

/**
 * Does the vector job queue exist?
 *
 * This returned `false` unconditionally, so `enqueueVectorReindexJobs` short-circuited on
 * every run and **the indexer never queued a single vector job**. Measured on a fresh DB
 * where the table demonstrably exists:
 *
 * ```
 * raw sqlite sees table          : true
 * db.get(sql`SELECT name …`)     : ["indexing_jobs"]     ← a positional array
 * row?.name === 'indexing_jobs'  : false
 * ```
 *
 * Drizzle's `db.get()` with a raw `sql` template yields the row as an **array**, not an
 * object. The `<{ name: string }>` type argument described a shape that never existed at
 * runtime — a generic is an assertion, not a check, so `tsc` had nothing to catch. The two
 * `tests/indexer/reindex-hardening.test.ts` cases have been failing on this since #2434 and
 * were invisible because CI did not run `tests/indexer/` (#2853).
 *
 * Both shapes are handled: a raw `sql` template gives the array, while a query built from a
 * Drizzle table gives the object, and this helper should not care which the caller used.
 */
function hasIndexingJobsTable(db: OracleDb): boolean {
  try {
    const row = db.get<{ name?: string } | [string] | undefined>(
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'indexing_jobs'`,
    );
    if (!row) return false;
    const name = Array.isArray(row) ? row[0] : row.name;
    return name === 'indexing_jobs';
  } catch {
    return false;
  }
}
