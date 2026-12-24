// #3388: SqliteVecAdapter.getMetadataByIds returns the stored ids of the ones asked, with their metadata; host.vector reads it to
// learn whose vector an id is. Real sqlite-vec store in a temp dir.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';

const dir = mkdtempSync(join(tmpdir(), 'sqlite-vec-byid-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const embedder: EmbeddingProvider = { name: 'u', dimensions: 3, async embed(t: string[]) { return t.map(() => [1, 0, 0]); } };

test('getMetadataByIds: only the stored ids of those asked, metadata parsed; an empty store answers nothing', async () => {
  const store = new SqliteVecAdapter('byid_unit', join(dir, 'vectors.db'), embedder);
  expect(await store.getMetadataByIds(['memory:a'])).toEqual({ ids: [], metadatas: [] });
  await store.addDocuments([
    { id: 'memory:a', document: 'a', metadata: { tenant_id: 'cedar' } },
    { id: "memory:it's", document: 'b', metadata: {} },
    { id: 'memory:c', document: 'c', metadata: { tenant_id: 'maple' } },
  ]);
  const out = await store.getMetadataByIds(['memory:a', "memory:it's", 'memory:missing']);
  expect(Object.fromEntries(out.ids.map((id, i) => [id, out.metadatas[i]]))).toEqual({ 'memory:a': { tenant_id: 'cedar' }, "memory:it's": {} });
  expect(await store.getMetadataByIds([])).toEqual({ ids: [], metadatas: [] });
  await store.close();
});
