/**
 * #3097 lease + backoff for indexing_jobs, and the dead-sweep for a claim that expired on its
 * last attempt. Split from jobs.test.ts (250-line rule). Time is passed explicitly, no sleeps.
 */
import { describe, it, expect, beforeEach } from 'bun:test';
import Database from 'bun:sqlite';
import { enqueueIndexJob, claimNextJob, markJobDone, markJobError, LEASE_MS, BACKOFF_BASE_MS, MAX_ATTEMPTS } from '@/indexer/jobs.ts';

const MODELS = { 'bge-m3': { collection: 'oracle_knowledge_bge_m3' } };

function freshDb(): Database {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE indexing_jobs (id TEXT PRIMARY KEY, doc_id TEXT NOT NULL, model_key TEXT NOT NULL,
    collection TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')*1000), claimed_at INTEGER, finished_at INTEGER, error TEXT);`);
  return db;
}

describe('lease + backoff', () => {
  let db: Database;
  beforeEach(() => { db = freshDb(); });
  const T = 1_800_000_000_000;

  it('expired lease is re-claimed; stale worker cannot overwrite', () => {
    enqueueIndexJob(db, { docId: 'd1', modelKey: 'bge-m3', models: MODELS });
    const a = claimNextJob(db, 'bge-m3', T)!;
    expect(claimNextJob(db, 'bge-m3', T + LEASE_MS - 1)).toBeNull();
    const b = claimNextJob(db, 'bge-m3', T + LEASE_MS)!;
    expect(b.id).toBe(a.id);
    expect(b.attempts).toBe(2);
    expect(markJobDone(db, a.id, a.claimedAt)).toBe(false); // lease lost
    expect(markJobDone(db, b.id, b.claimedAt)).toBe(true);
  });

  it('error retries after exponential backoff, dead at MAX_ATTEMPTS', () => {
    enqueueIndexJob(db, { docId: 'd1', modelKey: 'bge-m3', models: MODELS });
    let now = T;
    for (let n = 1; n <= MAX_ATTEMPTS; n++) {
      const j = claimNextJob(db, 'bge-m3', now)!;
      expect(j.attempts).toBe(n);
      markJobError(db, j.id, 'boom', j.claimedAt);
      const fin = db.query<{ f: number }, []>('SELECT finished_at f FROM indexing_jobs').get()!.f;
      const wait = Math.min(BACKOFF_BASE_MS * 2 ** (n - 1), 60 * 60_000);
      expect(claimNextJob(db, 'bge-m3', fin + wait - 1)).toBeNull();
      now = fin + wait;
    }
    expect(claimNextJob(db, 'bge-m3', now + 10 * 60 * 60_000)).toBeNull(); // dead
  });

  it('CLI-cancelled rows are never retried', () => {
    enqueueIndexJob(db, { docId: 'd1', modelKey: 'bge-m3', models: MODELS });
    db.run(`UPDATE indexing_jobs SET status='error', attempts=1, finished_at=0, error='cancelled by CLI'`);
    expect(claimNextJob(db, 'bge-m3', T)).toBeNull();
  });
});

describe('dead-sweep', () => {
  it('a claim whose lease expired on the last attempt is closed as an error, not left claimed', () => {
    const db = freshDb();
    const T0 = 1_800_000_000_000;
    enqueueIndexJob(db, { docId: 'd9', modelKey: 'bge-m3', models: MODELS });
    db.run(`UPDATE indexing_jobs SET status='claimed', claimed_at=${T0}, attempts=${MAX_ATTEMPTS}`);
    expect(claimNextJob(db, 'bge-m3', T0 + LEASE_MS)).toBeNull();
    const row = db.query<{ status: string; error: string }, []>('SELECT status, error FROM indexing_jobs').get()!;
    expect(row).toEqual({ status: 'error', error: 'lease expired on the last attempt' });
  });
});
