// #3383: a store that reads as empty (LanceDB swallows a table-open error as count 0 and lists nothing) while the
// manifest still holds rows for its model is a refusal: nothing deleted, no manifest row dropped.
import { afterEach, expect, test } from 'bun:test';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { world } from './purge-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

test('an empty-reading store with manifest rows refuses and keeps every manifest row', async () => {
  const w = world();
  const c = w.stores.c as any;
  const empty = { ids: [], documents: [], embeddings: [], metadatas: [] };
  c.getStats = async () => ({ count: 0 });
  c.getAllMetadata = async () => empty;
  c.getAllEmbeddings = async () => empty;
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: true });
  expect(report.refused).toContain('reads as empty');
  expect((w.db.query('SELECT count(*) AS n FROM vector_index_manifest').get() as { n: number }).n).toBe(3);
});

test('after deleting, only ids the store confirms gone lose their manifest rows', async () => {
  const w = world();
  const c = w.stores.c as any;
  const realDelete = c.deleteDocuments;
  c.deleteDocuments = async (ids: string[]) => realDelete(ids.filter((id) => id !== 'r1')); // r1 survives the delete
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: true });
  expect(report.refused).toBeUndefined();
  const left = (w.db.query('SELECT chunk_id FROM vector_index_manifest ORDER BY chunk_id').all() as Array<{ chunk_id: string }>).map((r) => r.chunk_id);
  expect(left).toEqual(['d1', 'r1']);
});
