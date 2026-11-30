/**
 * Post-rebuild check (#2954): the exact chunk-id set that was meant to be written must be
 * present in the vector store. A rebuild that drops a valid document must fail loudly,
 * not exit 0 with a clean summary.
 */
import type { VectorStoreAdapter } from '../vector/types.ts';

export interface VectorIndexVerification {
  /** false when the adapter cannot list ids — the diff could not be taken. */
  checked: boolean;
  missingIds: string[];
}

export async function verifyVectorIndex(
  store: Pick<VectorStoreAdapter, 'getStats'> & Partial<Pick<VectorStoreAdapter, 'getAllMetadata' | 'getAllEmbeddings'>>,
  expectedIds: Iterable<string>,
): Promise<VectorIndexVerification> {
  const expected = [...new Set(expectedIds)];
  const read = store.getAllMetadata?.bind(store) ?? store.getAllEmbeddings?.bind(store);
  if (!read) return { checked: false, missingIds: [] };
  const count = (await store.getStats()).count;
  const snapshot = await read(Math.max(count, expected.length) + 1);
  const present = new Set(snapshot.ids);
  return { checked: true, missingIds: expected.filter((id) => !present.has(id)) };
}
