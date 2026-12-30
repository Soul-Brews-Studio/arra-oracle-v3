// #3388: SqliteVecAdapter.deleteDocuments removes ids from both `<name>_meta` and `<name>_vec`, so purge-private
// --apply works on the default engine. Real sqlite-vec store in a temp dir.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Database } from 'bun:sqlite';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';

const dir = mkdtempSync(join(tmpdir(), 'sqlite-vec-del-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const embedder: EmbeddingProvider = { name: 'u', dimensions: 3, model: 'u', async embed(t: string[]) { return t.map(() => [1, 0, 0]); } };

test('deleteDocuments drops the ids from meta and vec and leaves the rest', async () => {
  const dbPath = join(dir, 'vectors.db');
  const store = new SqliteVecAdapter('del_unit', dbPath, embedder);
  await store.addDocuments(['a', 'b', 'c'].map((id) => ({ id, document: id, metadata: {} })));
  await store.deleteDocuments!(['a', 'c']);
  await store.connect();
  expect((await store.getAllMetadata()).ids).toEqual(['b']);
  expect((await store.getStats()).count).toBe(1);
  await expect(store.queryById('a')).rejects.toThrow('No embedding found'); // gone from vec too
  expect((await store.queryById('b', 1)).ids).toEqual([]);
  await store.close();
  const raw = new Database(dbPath, { readonly: true });
  expect((raw.query('SELECT count(*) AS n FROM "del_unit_meta"').get() as { n: number }).n).toBe(1);
  raw.close();
});
