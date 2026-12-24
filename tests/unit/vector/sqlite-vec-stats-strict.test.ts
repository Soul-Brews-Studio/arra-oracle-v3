// #3388: SqliteVecAdapter.getStatsStrict reads a missing table as 0 but throws any other error (a lock, I/O);
// getStats stays lenient for the serving callers.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';

const dir = mkdtempSync(join(tmpdir(), 'sqlite-vec-stats-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const embedder: EmbeddingProvider = { name: 'u', dimensions: 3, model: 'u', async embed(t: string[]) { return t.map(() => [1, 0, 0]); } };

test('a locked database throws from getStatsStrict and reads 0 from getStats', async () => {
  const store = new SqliteVecAdapter('stats_unit', join(dir, 'v.db'), embedder);
  await store.addDocuments([{ id: 'a', document: 'a', metadata: {} }]);
  await store.connect();
  expect((await store.getStatsStrict()).count).toBe(1);
  (store as any).db = { select: () => { throw new Error('database is locked'); } };
  await expect(store.getStatsStrict()).rejects.toThrow('locked');
  expect((await store.getStats()).count).toBe(0);
});

test('a table that does not exist yet counts 0 in getStatsStrict', async () => {
  const store = new SqliteVecAdapter('stats_none', join(dir, 'v2.db'), embedder);
  await store.connect();
  (store as any).db = { select: () => { throw new Error('no such table: stats_none_meta'); } };
  expect((await store.getStatsStrict()).count).toBe(0);
});
