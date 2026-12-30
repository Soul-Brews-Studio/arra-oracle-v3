/** planVectorIndex: ids in keepIds are never stale, pruneStale:false still keeps its meaning (#3374). */
import { expect, test } from 'bun:test';
import { planVectorIndex, type VectorManifestRow } from '@/indexer/vector-index-manifest.ts';

const row = (chunkId: string): VectorManifestRow => ({ chunkId, sourceFile: 'x', modelKey: 'm', contentHash: 'h', updatedAt: 1, indexedAt: 1 });
const previous = new Map([['gone', row('gone')], ['other', row('other')]]);

test('keepIds survive pruning, an unlisted missing id is stale', () => {
  const plan = planVectorIndex([], previous, 'm', { pruneStale: true, keepIds: new Set(['other']) });
  expect(plan.staleIds).toEqual(['gone']);
});

test('pruneStale:false still prunes nothing', () => {
  expect(planVectorIndex([], previous, 'm', { pruneStale: false }).staleIds).toEqual([]);
});
