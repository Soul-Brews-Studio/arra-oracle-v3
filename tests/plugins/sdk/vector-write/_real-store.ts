/** host.vector over a real local adapter in a temp dir, for the tests that prove a space keeps writing its own vectors (#3388). */
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import type { EmbeddingProvider, VectorStoreAdapter } from '@/vector/types.ts';

export const unitEmbedder: EmbeddingProvider = { name: 'u', dimensions: 4, async embed(t: string[]) { return t.map(() => [1, 0, 0, 0]); } };

export async function realStore(kind: 'sqlite-vec' | 'lancedb'): Promise<VectorStoreAdapter> {
  const dir = tempDir(`host-vector-${kind}-`);
  const store: VectorStoreAdapter = kind === 'lancedb'
    ? new (await import('@/vector/adapters/lancedb.ts')).LanceDBAdapter('own_ids', dir, unitEmbedder)
    : new (await import('@/vector/adapters/sqlite-vec.ts')).SqliteVecAdapter('own_ids', join(dir, 'vectors.db'), unitEmbedder);
  setHostVectorBackend({ models: () => ({ m: { collection: 'own_ids', model: 'm', adapter: kind } }), store: async () => store as never, embedder: () => unitEmbedder });
  return store;
}

const connected = () => createHostVector('memory-tiers', true).connect();
export const add = (tenant: string | undefined, id: string, text = `${tenant ?? 'default'} text`) =>
  runWithTenant(tenant, async () => (await connected()).addDocuments([{ id, document: text, metadata: { kind: 'memory' } }]));
export const del = (tenant: string | undefined, ids: string[]) => runWithTenant(tenant, async () => (await connected()).deleteDocuments(ids));

/** id -> [tenant stamp, kind] of what the store holds under these ids. */
export async function stored(store: VectorStoreAdapter, ids: string[]): Promise<Record<string, unknown>> {
  const read = await store.getMetadataByIds!(ids);
  return Object.fromEntries(read.ids.map((id, i) => [id, read.metadatas[i].tenant_id]));
}

/** The same story on every local adapter: each space adds, updates and deletes its own; the other space's id is refused; a race has one winner. */
export async function ownIdsStory(store: VectorStoreAdapter, expect: (value: unknown) => any): Promise<void> {
  await add(undefined, 'memory:d1');
  await add('default', 'memory:d1', 'updated');
  await add('cedar', 'memory:c1');
  await add('cedar', 'memory:c1', 'updated');
  expect(await stored(store, ['memory:d1', 'memory:c1'])).toEqual({ 'memory:d1': 'default', 'memory:c1': 'cedar' });
  await expect(add('maple', 'memory:c1')).rejects.toThrow(/another space/);
  await expect(add(undefined, 'memory:c1')).rejects.toThrow(/another space/);
  await expect(del('cedar', ['memory:d1'])).rejects.toThrow(/another space/);
  const race = await Promise.allSettled([add('cedar', 'memory:new'), add('maple', 'memory:new')]);
  expect(race.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  expect(await stored(store, ['memory:new'])).toEqual({ 'memory:new': race[0].status === 'fulfilled' ? 'cedar' : 'maple' });
  await del(undefined, ['memory:d1']);
  await del('cedar', ['memory:c1']);
  expect(await stored(store, ['memory:d1', 'memory:c1'])).toEqual({});
}
