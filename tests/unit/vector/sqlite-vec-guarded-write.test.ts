// #3388: sqlite-vec runs the caller's check inside the write transaction: the check reads what is stored (another connection's
// rows too) and a throw leaves the store as it was. Real sqlite-vec store in a temp dir.
import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';

const file = join(tempDir('sqlite-vec-guarded-'), 'vectors.db');
const embedder: EmbeddingProvider = { name: 'u', dimensions: 3, async embed(t: string[]) { return t.map(() => [1, 0, 0]); } };
const doc = (id: string, tenant: string) => ({ id, document: `${tenant} text`, metadata: { tenant_id: tenant } });
const stampsOf = async (store: SqliteVecAdapter, ids: string[]) => { const r = await store.getMetadataByIds(ids); return Object.fromEntries(r.ids.map((id, i) => [id, r.metadatas[i].tenant_id])); };

test('the guard reads the rows another connection committed, and its throw writes nothing', async () => {
  const one = new SqliteVecAdapter('guarded', file, embedder);
  const two = new SqliteVecAdapter('guarded', file, embedder);
  let seen: unknown;
  await one.addDocumentsGuarded([doc('memory:a', 'cedar')], (read) => { seen = read(['memory:a']); });
  expect(seen).toEqual({ ids: [], metadatas: [] }); // a new store: the id was free
  const refuse = (read: (ids: string[]) => { ids: string[] }) => { if (read(['memory:a', 'memory:b']).ids.length > 0) throw new Error('taken'); };
  await expect(two.addDocumentsGuarded([doc('memory:b', 'maple'), doc('memory:a', 'maple')], refuse)).rejects.toThrow('taken');
  expect(await stampsOf(two, ['memory:a', 'memory:b'])).toEqual({ 'memory:a': 'cedar' });
  await expect(two.deleteDocumentsGuarded(['memory:a'], refuse)).rejects.toThrow('taken');
  expect((await one.getStats()).count).toBe(1);
  await two.deleteDocumentsGuarded(['memory:a'], () => {});
  expect((await one.getStats()).count).toBe(0);
  await one.close(); await two.close();
});
