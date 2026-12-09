/** #3181: claimJobs(n) claims n runnable jobs in one statement, oldest first across pending, expired claims and retryable errors. */
import { describe, expect, test } from 'bun:test';
import Database from 'bun:sqlite';
import { claimJobs, claimNextJob, LEASE_MS, BACKOFF_BASE_MS, MAX_ATTEMPTS } from '@/indexer/jobs.ts';

const T = 1_800_000_000_000;

function seeded(): Database {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE indexing_jobs (id TEXT PRIMARY KEY, doc_id TEXT NOT NULL, model_key TEXT NOT NULL,
    collection TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, claimed_at INTEGER, finished_at INTEGER, error TEXT);`);
  const add = db.prepare(`INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at, claimed_at, finished_at, error)
    VALUES (?, ?, ?, 'c', ?, ?, ?, ?, ?, ?)`);
  add.run('p1', 'd1', 'm', 'pending', 0, 10, null, null, null);
  add.run('exp', 'd2', 'm', 'claimed', 1, 20, T - LEASE_MS, null, null); // lease just ran out
  add.run('live', 'd3', 'm', 'claimed', 1, 25, T - 1, null, null); // still held
  add.run('err', 'd4', 'm', 'error', 1, 30, T - 1000, T - BACKOFF_BASE_MS, 'boom'); // backoff elapsed
  add.run('wait', 'd5', 'm', 'error', 1, 35, T - 1000, T - 1, 'boom'); // still backing off
  add.run('dead', 'd6', 'm', 'error', MAX_ATTEMPTS, 36, T - 1000, T - 3_600_000, 'boom');
  add.run('p2', 'd7', 'm', 'pending', 0, 40, null, null, null);
  add.run('other', 'd8', 'other-model', 'pending', 0, 5, null, null, null);
  return db;
}

describe('claimJobs', () => {
  test('hands out the runnable jobs of the model oldest first, in one call', () => {
    const jobs = claimJobs(seeded(), 'm', 10, T);
    expect(jobs.map((job) => job.id)).toEqual(['p1', 'exp', 'err', 'p2']);
    expect(jobs.map((job) => job.attempts)).toEqual([1, 2, 2, 1]);
    expect(jobs.every((job) => job.claimedAt === T)).toBe(true);
  });

  test('takes only n, the oldest n', () => {
    expect(claimJobs(seeded(), 'm', 2, T).map((job) => job.id)).toEqual(['p1', 'exp']);
  });

  test('a second claim never gets a row the first one holds', () => {
    const db = seeded();
    const first = claimJobs(db, 'm', 2, T).map((job) => job.id);
    const second = claimJobs(db, 'm', 10, T).map((job) => job.id);
    expect(second).toEqual(['err', 'p2']);
    expect(first.filter((id) => second.includes(id))).toEqual([]);
    expect(claimJobs(db, 'm', 10, T)).toEqual([]);
  });

  test('claimNextJob is the n = 1 case', () => {
    const db = seeded();
    expect(claimNextJob(db, 'm', T)?.id).toBe('p1');
    expect(claimNextJob(db, 'm', T)?.id).toBe('exp');
    expect(claimNextJob(db, 'none', T)).toBeNull();
  });

  test('the dead-sweep runs inside the batch claim', () => {
    const db = seeded();
    db.run(`UPDATE indexing_jobs SET status = 'claimed', claimed_at = ${T - LEASE_MS}, attempts = ${MAX_ATTEMPTS} WHERE id = 'dead'`);
    claimJobs(db, 'm', 10, T);
    expect(db.query('SELECT status, error FROM indexing_jobs WHERE id = ?').get('dead')).toEqual({ status: 'error', error: 'lease expired on the last attempt' });
  });
});
