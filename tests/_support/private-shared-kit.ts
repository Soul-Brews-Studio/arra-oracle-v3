// Writes into the made-up shared collections of private-cli-kit as another process would (#3436).
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import type { VectorStoreAdapter } from '@/vector/adapter.ts';
import { quietly, shared, textOf } from '@tests/_support/private-cli-kit.ts';
import { vectorOf } from '@tests/_support/private-store-kit.ts';

export interface Rewrite { text?: string; metadata?: Record<string, string>; vector?: number[] }

/** Writes row `id` into both collections, or the one named: the same as it was, but for what `change` says. */
export async function writeShared(id: string, change: Rewrite, only?: 'sqlite-vec' | 'lancedb'): Promise<void> {
  return quietly(() => write(id, change, only));
}
async function write(id: string, change: Rewrite, only?: 'sqlite-vec' | 'lancedb'): Promise<void> {
  const text = change.text ?? textOf(id), vector = change.vector ?? vectorOf(textOf(id));
  const embedder = { name: 'made-up', dimensions: 768, embed: async (texts: string[]) => texts.map(() => vector) };
  const all: VectorStoreAdapter[] = [new SqliteVecAdapter('made_up_one', shared.vec, embedder), new LanceDBAdapter('made_up_two', shared.lance, embedder)];
  for (const store of all) {
    if (only && store.name !== only) continue;
    await store.connect();
    await store.addDocuments([{ id, document: text, metadata: change.metadata ?? { tenant_id: 'relic', type: 'learning' }, ...(store.name === 'lancedb' ? { vector } : {}) }]);
    await store.close();
  }
}
