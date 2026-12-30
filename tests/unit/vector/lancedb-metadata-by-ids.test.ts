// #3388: LanceDBAdapter.getMetadataByIds returns the stored ids of the ones asked, with their metadata; host.vector reads it to
// learn whose vector an id is. Real LanceDB in a temp dir.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';

const dir = mkdtempSync(join(tmpdir(), 'lancedb-byid-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const embedder: EmbeddingProvider = { name: 'u', dimensions: 4, async embed(t: string[]) { return t.map(() => [1, 0, 0, 0]); } };

test('getMetadataByIds: only the stored ids of those asked, metadata parsed; no table answers nothing', async () => {
  const store = new LanceDBAdapter('byid_unit', dir, embedder);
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
