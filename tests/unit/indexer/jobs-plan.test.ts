/**
 * #3181: the claim must never read the whole job table. It did: `SCAN indexing_jobs` + a temp B-tree, 0.33-0.83 s per claim over
 * 953k rows. This runs EXPLAIN QUERY PLAN on every statement the claim path issues, on a database built from the real
 * migrations and seeded with a few thousand rows, once as built and once after ANALYZE (stats change SQLite's plan).
 * A plan is not a timing, so it does not flake; it goes red the moment a branch loses its index.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import Database from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'path';
import { CLAIM_SQL, SWEEP_SQL, claimArgs, sweepArgs, LEASE_MS } from '@/indexer/jobs-claim.ts';

const NOW = 1_800_000_000_000;
let db: Database;

beforeAll(() => {
  db = new Database(':memory:');
  migrate(drizzle(db), { migrationsFolder: join(import.meta.dir, '../../../src/db/migrations') });
  const seed = db.prepare(`INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at, claimed_at, finished_at, error)
    VALUES (?, ?, ?, 'c', ?, ?, ?, ?, ?, ?)`);
  db.transaction(() => {
    for (let i = 0; i < 6000; i++) {
      const model = i % 2 ? 'm1' : 'm2';
      const status = i % 12 === 0 ? 'pending' : i % 12 === 1 ? 'claimed' : i % 12 === 2 ? 'error' : 'done';
      seed.run(`j${i}`, `d${i}`, model, status, status === 'pending' ? 0 : 1, i, status === 'claimed' ? NOW - 2 * LEASE_MS : null, NOW - 3_600_000, status === 'error' ? 'boom' : null);
    }
  })();
});
afterAll(() => db.close());

const plan = (sql: string, args: Array<string | number>) =>
  (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args) as Array<{ detail: string }>).map((row) => row.detail);

function check(label: string) {
  describe(label, () => {
    test('the claim reads no table by scan, one index search per branch', () => {
      const lines = plan(CLAIM_SQL, claimArgs('m1', 10, NOW, LEASE_MS));
      expect(lines.filter((line) => line.includes('SCAN indexing_jobs'))).toEqual([]);
      for (const index of ['idx_indexing_jobs_next', 'idx_indexing_jobs_claimed', 'idx_indexing_jobs_error']) {
        expect(lines.some((line) => line.startsWith('SEARCH indexing_jobs USING INDEX ' + index))).toBe(true);
      }
    });

    test('the dead-sweep reads the claimed index, not the table', () => {
      const lines = plan(SWEEP_SQL, sweepArgs('m1', NOW, LEASE_MS));
      expect(lines.join(' | ')).not.toContain('SCAN indexing_jobs');
      expect(lines.join(' | ')).toContain('USING INDEX idx_indexing_jobs_claimed');
    });

    test('the pending branch comes out of its index already ordered: no sort over the pending rows', () => {
      const pending = plan(CLAIM_SQL, claimArgs('m1', 10, NOW, LEASE_MS));
      const at = pending.findIndex((line) => line.includes('idx_indexing_jobs_next'));
      expect(pending[at + 1]).not.toContain('TEMP B-TREE');
    });
  });
}

check('as migrated');
describe('after ANALYZE', () => {
  beforeAll(() => { db.exec('ANALYZE'); });
  check('with statistics');
});
