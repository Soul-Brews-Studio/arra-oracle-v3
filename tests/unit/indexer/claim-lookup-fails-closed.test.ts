/** Nobody can say whose a note is (the lookup fails): no job is handed out, and none is ended or used up for it either. */
import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { claimJobs } from '@/indexer/jobs-claim.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

let undo = () => {};
afterEach(() => undo());

test('the lookup fails: claim throws and the queue is as it was; when it works again the public job alone is handed out', () => {
  undo = setEnv({ ORACLE_PRIVATE_SPACES: 'birch' });
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE indexing_jobs (id TEXT PRIMARY KEY, doc_id TEXT, model_key TEXT, collection TEXT, status TEXT, attempts INTEGER, error TEXT, claimed_at INTEGER, finished_at INTEGER, created_at INTEGER);
    CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, wrong TEXT);
    INSERT INTO oracle_documents VALUES ('open', 'default'), ('hidden', 'birch');
    INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at) VALUES ('j1', 'open', 'm', 'c', 'pending', 0, 1), ('j2', 'hidden', 'm', 'c', 'pending', 0, 2);
    INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, claimed_at, created_at) VALUES ('j3', 'open', 'm', 'c', 'claimed', 5, 1, 3);`); // j3: a dead lease, which a claim sweeps
  const queue = () => db.query('SELECT * FROM indexing_jobs ORDER BY id').all();
  const before = queue();

  expect(() => claimJobs(db as never, 'm', 5)).toThrow('tenant_id');
  expect(queue()).toEqual(before);

  db.exec('ALTER TABLE oracle_documents RENAME COLUMN wrong TO tenant_id');
  expect(claimJobs(db as never, 'm', 5).map((job) => job.id)).toEqual(['j1']);
  db.close();
});
