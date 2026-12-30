/** A failed batch is counted AND its message survives, so the indexer route can report why (#3378). */
import { expect, test } from 'bun:test';
import type { VectorDocument, VectorStoreAdapter } from '@/vector/types.ts';
import { applyVectorIndexPlan, planVectorIndex } from '@/indexer/vector-index-manifest.ts';

const doc = (id: string): VectorDocument => ({ id, document: `text ${id}`, metadata: { source_file: `${id}.md` } });

test('applyVectorIndexPlan keeps the first batch error message', async () => {
  const docs = [doc('a'), doc('b')];
  const store = {
    addDocuments: async () => { throw new Error('boom'); },
    deleteCollection: async () => {},
    ensureCollection: async () => {},
  } as unknown as VectorStoreAdapter;
  const plan = planVectorIndex(docs, new Map(), 'bge-m3', { now: 1 });
  const applied = await applyVectorIndexPlan(store, plan, { batchSize: 10, replaceBaseline: true });
  expect(applied.errors).toBe(1);
  expect(applied.failedIds).toEqual(['a', 'b']);
  expect(applied.firstError).toBe('boom');
});
