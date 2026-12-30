import { describe, expect, test } from 'bun:test';
import type { EmbeddingProvider } from '@/vector/types.ts';

const embedder: EmbeddingProvider = {
  name: 'unit-embedder',
  dimensions: 3,
  model: 'unit-model',
  async embed(texts: string[]) {
    return texts.map((text) => text === 'query' ? [0.1, 0.2, 0.3] : [0.3, 0.2, 0.1]);
  },
};

import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';

describe('SqliteVecAdapter unit behavior without sqlite-vec extension', () => {
  test('not-connected guards and empty-result helpers are stable', async () => {
    const adapter = new SqliteVecAdapter('unit_sqlite', '/tmp/unit-sqlite.db', embedder);
    // Methods connect on first use; when the extension cannot load, each one rejects with the load error.
    const loadError = 'Failed to load sqlite-vec extension. Install: bun add sqlite-vec';
    (adapter as any).connect = async () => { throw new Error(loadError); };

    await expect(adapter.ensureCollection()).rejects.toThrow(loadError);
    await expect(adapter.deleteCollection()).rejects.toThrow(loadError);
    await expect(adapter.query('query')).rejects.toThrow(loadError);
    await expect(adapter.queryById('doc-a')).rejects.toThrow(loadError);
    await expect(adapter.queryByVector([0.1, 0.2, 0.3])).rejects.toThrow(loadError);
    await adapter.addDocuments([]);
    expect(await adapter.getStats()).toEqual({ count: 0 });
    expect(await adapter.getCollectionInfo()).toEqual({ name: 'unit_sqlite', count: 0 });
    expect(await adapter.getAllEmbeddings()).toEqual({ ids: [], embeddings: [], metadatas: [] });
  });

  test('queryByVector searches raw vectors with sqlite L2 distance', async () => {
    const adapter = new SqliteVecAdapter('unit_sqlite', '/tmp/unit-sqlite.db', embedder) as any;
    adapter.db = {
      select(selection: Record<string, unknown>) {
        expect(Object.keys(selection)).toEqual(['id', 'distance', 'document', 'metadata']);
        return { from: () => ({ innerJoin: () => ({ orderBy: () => ({
          limit(value: number) {
            expect(value).toBe(2);
            return { all: () => [
              { id: 'doc-a', distance: 0.12, document: 'alpha', metadata: '{"type":"learning"}' },
              { id: 'doc-b', distance: 0.34, document: 'beta', metadata: '{"type":"pattern"}' },
            ] };
          },
        }) }) }) };
      },
    };

    const result = await adapter.queryByVector([0.4, 0.5, 0.6], 2);
    expect(result).toEqual({
      ids: ['doc-a', 'doc-b'],
      documents: ['alpha', 'beta'],
      distances: [0.12, 0.34],
      metadatas: [{ type: 'learning' }, { type: 'pattern' }],
    });
  });
});
