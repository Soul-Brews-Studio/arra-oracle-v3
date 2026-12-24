// #3388: a LanceDB table that fails to open is not "empty". getStatsStrict throws on it (table-not-found is still 0),
// and purge-private refuses instead of reporting 0 private ids in that store (main or entity table).
import { afterEach, expect, test } from 'bun:test';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { world } from './purge-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });
const embedder = { name: 'u', dimensions: 3, model: 'u', async embed(t: string[]) { return t.map(() => [1, 0, 0]); } };

function lance(db: unknown) {
  const a = new LanceDBAdapter('c', '/nonexistent', embedder as never) as any;
  a.db = db;
  return a as LanceDBAdapter;
}

test('getStatsStrict throws on an open error and reads a missing table as 0', async () => {
  const broken = lance({ tableNames: async () => ['c'], openTable: async () => { throw new Error('IO error: manifest unreadable'); } });
  await expect(broken.getStatsStrict()).rejects.toThrow('unreadable');
  expect(await broken.getStats()).toEqual({ count: 0 }); // serving paths keep the lenient read
  const missing = lance({ tableNames: async () => [] });
  expect(await missing.getStatsStrict()).toEqual({ count: 0 });
});

test('purge refuses when the entity table cannot be opened', async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const w = world();
  (w.stores.c_entities as any).getStatsStrict = async () => { throw new Error('IO error: manifest unreadable'); };
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: true });
  expect(report.refused).toContain('could not list');
  expect((w.stores.c_entities as any).ids().length).toBe(3);
  expect((w.stores.c as any).deleted).toEqual([]);
});
