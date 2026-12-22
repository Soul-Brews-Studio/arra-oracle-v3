/**
 * The shared store's collections, for the `private-store` commands (#3436), read and written through VectorStoreAdapter.
 *
 * The adapters are made here and not by the factory, for one reason: the factory's embedder sends text to the shared
 * embedder, which may run elsewhere. Here the embedder answers with the vectors it was handed, or not at all, so no text of
 * a private space leaves the process. A collection whose store file or folder does not exist is left out, never created; one
 * that cannot be looked into (a relative path, an address elsewhere) is an error, as it could hold rows of the space.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { LANCEDB_DIR, VECTORS_DB_PATH } from '@/config.ts';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import type { ExpectedRow } from '@/vector/adapters/unchanged.ts';
import { entityCollectionName } from '@/vector/entities.ts';
import { getEmbeddingModels } from '@/vector/factory.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';
import { localStorePath } from '../commands/vectors-dry-run.ts';
import { Refused, type Log } from './context.ts';

export interface SharedCollection { adapter: 'sqlite-vec' | 'lancedb'; collection: string; path: string; model: string }

/** The same collection: engine, name, real place and the model its vectors are of. */
export const placeKey = ({ adapter, collection, path: at, model }: SharedCollection): string => JSON.stringify([adapter, collection, at, model]);

export function sharedCollections(log?: Log, models = getEmbeddingModels()): SharedCollection[] {
  const found = new Map<string, SharedCollection>();
  for (const preset of Object.values(models)) {
    const adapter: string = preset.adapter || 'lancedb';
    const at = localStorePath(preset, { sqliteVec: VECTORS_DB_PATH, lancedb: LANCEDB_DIR });
    if (at === null || (adapter !== 'sqlite-vec' && adapter !== 'lancedb')) throw new Refused('a shared collection uses an engine these commands do not read');
    const unreadable = new Refused(`the shared collection ${preset.collection} is at a place these commands cannot read (a relative path, an address, or a folder closed to this user)`);
    if (!path.isAbsolute(at)) throw unreadable;
    let real: string;
    try { real = fs.realpathSync.native(at); } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw unreadable;
      log?.(`${adapter} ${preset.collection}: there is no store at its place, left out`);
      continue;
    }
    for (const collection of [preset.collection, entityCollectionName(preset.collection)]) {
      const one: SharedCollection = { adapter: adapter as SharedCollection['adapter'], collection, path: real, model: preset.model };
      found.set(placeKey(one), one);
    }
  }
  return [...found.values()];
}

/** The table is there already. Looked at without opening it for writing: the undo creates nothing. */
export function hasCollection({ adapter, collection, path: at }: SharedCollection): boolean {
  if (adapter === 'lancedb') return fs.existsSync(path.join(at, `${collection}.lance`));
  const db = new Database(at, { readonly: true });
  try {
    const tables = db.query('SELECT name FROM sqlite_master WHERE name IN (?, ?)').all(`${collection}_meta`, `${collection}_vec`);
    return tables.length === 2;
  } finally { db.close(); }
}

/** `replay` answers the next call to embed, once: the vectors of the rows about to be written back. */
export async function openShared({ adapter, collection, path: at }: SharedCollection, dimensions = 768) {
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
  const store = adapter === 'sqlite-vec' ? new SqliteVecAdapter(collection, at, embedder) : new LanceDBAdapter(collection, at, embedder);
  await store.connect();
  return {
    store,
    replay: (vectors: number[][]) => { next = vectors; },
    removeUnchanged: (rows: ExpectedRow[]) => store.deleteUnchanged(rows),
  };
}

/** An error other than "there is no such collection yet" is an error: an unreadable store is not an empty one. */
export async function strictCount(store: { getStatsStrict?(): Promise<{ count: number }> }): Promise<number> {
  if (!store.getStatsStrict) throw new Refused('a shared store cannot say how many rows it holds');
  return (await store.getStatsStrict()).count;
}
