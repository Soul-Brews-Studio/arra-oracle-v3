// #3383: `vectors purge-private --apply` removes private ids (and their :entity: ids), their manifest rows, and cancels their pending jobs.
import { afterEach, expect, test } from 'bun:test';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { world } from './vectors/purge-kit.ts';
import { fakeStore, privateDb, seedDoc } from '../scripts/private-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

test('apply deletes private ids from main and entity collections and leaves shared ones', async () => {
  const w = world();
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: true, log: () => {} });
  expect(w.stores.c.ids()).toEqual(['d1']);
  expect(w.stores.c_entities.ids()).toEqual(['d1:entity:a']);
  expect(report.models[0]).toMatchObject({ main: 2, entity: 2, deleted: 4 });
});

test('apply removes the private manifest rows and cancels their pending jobs only', async () => {
  const w = world();
  await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: true, log: () => {} });
  expect(w.db.query('SELECT chunk_id FROM vector_index_manifest').all()).toEqual([{ chunk_id: 'd1' }]);
  const jobs = w.db.query('SELECT id, status FROM indexing_jobs ORDER BY id').all();
  expect(jobs).toEqual([{ id: 'j1', status: 'error' }, { id: 'j2', status: 'pending' }, { id: 'j3', status: 'done' }]);
});

test('apply deletes in batches of 500', async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const db = privateDb();
  const ids = Array.from({ length: 1200 }, (_, i) => `r${i}`);
  for (const id of ids) seedDoc(db, id, 'relic');
  const store = fakeStore(ids);
  await runPurgePrivate({ sqlite: db, models: { m: { collection: 'c', model: 'x' } } as never, createStore: () => store as never, apply: true, log: () => {} });
  expect(store.deleted.map((b) => b.length)).toEqual([500, 500, 200]);
});

test('a store without deleteDocuments is refused and nothing is touched', async () => {
  const w = world({ canDelete: false });
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: true, log: () => {} });
  expect(report.refused).toContain('deleteDocuments');
  expect(w.stores.c.ids().length).toBe(3);
  expect(w.db.query('SELECT COUNT(*) AS n FROM vector_index_manifest').get()).toEqual({ n: 3 });
});
