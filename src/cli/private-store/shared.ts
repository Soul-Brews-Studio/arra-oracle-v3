/**
 * The shared store's collections, for the `private-store` commands (#3436), read and written through VectorStoreAdapter.
 *
 * The adapters are made here and not by the factory, for one reason: the factory's embedder sends text to the shared
 * embedder, which may run elsewhere. Here the embedder answers with the vectors it was handed, or not at all, so no text of
 * a private space leaves the process. A collection whose store file or folder does not exist is left out, never created.
 */
import fs from 'node:fs';
import { LANCEDB_DIR, VECTORS_DB_PATH } from '@/config.ts';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import { entityCollectionName } from '@/vector/entities.ts';
import { getEmbeddingModels } from '@/vector/factory.ts';
import type { VectorStoreAdapter } from '@/vector/adapter.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';
import { localStorePath } from '../commands/vectors-dry-run.ts';
import { Refused } from './context.ts';

export interface SharedCollection { adapter: 'sqlite-vec' | 'lancedb'; collection: string; path: string }

export function sharedCollections(models = getEmbeddingModels()): SharedCollection[] {
  const found = new Map<string, SharedCollection>();
  for (const preset of Object.values(models)) {
    const adapter: string = preset.adapter || 'lancedb';
    const at = localStorePath(preset, { sqliteVec: VECTORS_DB_PATH, lancedb: LANCEDB_DIR });
    // A store that cannot be looked into could hold rows of the space: say so rather than report none.
    if (at === null || (adapter !== 'sqlite-vec' && adapter !== 'lancedb')) throw new Refused('a shared collection uses an engine these commands do not read');
    if (!fs.existsSync(at)) continue;
    for (const collection of [preset.collection, entityCollectionName(preset.collection)]) {
      found.set(JSON.stringify([adapter, at, collection]), { adapter, collection, path: at });
    }
  }
  return [...found.values()];
}

/** `replay` answers the next call to embed, once: the vectors of the rows about to be written back. */
export async function openShared({ adapter, collection, path }: SharedCollection, dimensions = 768) {
  let next: number[][] | null = null;
  const embedder: EmbeddingProvider = {
    name: 'replay', dimensions,
    embed: async (texts) => {
      const vectors = next;
      next = null;
      if (!vectors || vectors.length !== texts.length) throw new Refused('this command embeds nothing into the shared store');
      return vectors;
    },
  };
  const store: VectorStoreAdapter = adapter === 'sqlite-vec' ? new SqliteVecAdapter(collection, path, embedder) : new LanceDBAdapter(collection, path, embedder);
  await store.connect();
  return { store, replay: (vectors: number[][]) => { next = vectors; } };
}

/** An error other than "there is no such collection yet" is an error: an unreadable store is not an empty one. */
export async function strictCount(store: VectorStoreAdapter): Promise<number> {
  if (!store.getStatsStrict) throw new Refused('a shared store cannot say how many rows it holds');
  return (await store.getStatsStrict()).count;
}
