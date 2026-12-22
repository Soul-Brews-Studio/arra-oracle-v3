import { expect, test } from 'bun:test';
import { closeCachedVectorStores, getVectorStoreByModel, reloadCachedVectorStores } from '@/vector/factory.ts';
import type { VectorStoreAdapter } from '@/vector/types.ts';
import { tempDir } from './helpers.ts';

function models(collection: string) {
  return {
    reload_model: {
      collection,
      model: 'reload-model',
      adapter: 'sqlite-vec' as const,
      dataPath: tempDir('arra-vector-reload-'),
      embedder: { backend: 'none' as const },
    },
  };
}

test('reloadCachedVectorStores closes, recreates, and reconnects running adapters', async () => {
  const oldStore = getVectorStoreByModel('reload_model', models('before'), async () => {});
  const connected: string[] = [];

  try {
    const result = await reloadCachedVectorStores(models('after'), async (store: VectorStoreAdapter) => {
      connected.push(store.name);
    });
    const newStore = getVectorStoreByModel('reload_model', models('after'), async () => {});

    expect(result).toEqual({ reloaded: 1 });
    expect(newStore).not.toBe(oldStore);
    expect(connected).toEqual(['sqlite-vec']);
  } finally {
    await closeCachedVectorStores();
  }
});
