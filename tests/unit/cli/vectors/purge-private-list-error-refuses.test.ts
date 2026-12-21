// #3383: a store whose id listing breaks is not "empty". Only a missing collection counts as holding nothing.
import { afterEach, expect, test } from 'bun:test';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { world } from './purge-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

function broken(message: string) {
  const w = world();
  const main = w.stores.c as any;
  main.getAllMetadata = async () => { throw new Error(message); };
  main.getAllEmbeddings = undefined;
  return w;
}
const manifestCount = (w: ReturnType<typeof world>) => (w.db.query('SELECT COUNT(*) AS n FROM vector_index_manifest').get() as { n: number }).n;

test('an IO error while listing refuses, deletes nothing and keeps the manifest', async () => {
  const w = broken('lance: IO error');
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: true });
  expect(report.refused).toContain('lance: IO error');
  expect(report.deleted).toBeUndefined();
  expect((w.stores.c as any).deleted).toEqual([]);
  expect((w.stores.c_entities as any).deleted).toEqual([]);
  expect(manifestCount(w)).toBe(3);
});

test('a collection that does not exist yet counts as empty', async () => {
  const w = broken("Table 'c' was not found");
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: false });
  expect(report.refused).toBeUndefined();
  expect(report.models[0].main).toBe(0);
});
