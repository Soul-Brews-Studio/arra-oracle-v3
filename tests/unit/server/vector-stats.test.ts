import { expect, test } from 'bun:test';
import { collectionStats, type VectorStatsDeps } from '@/server/vector-stats.ts';

const deps = (over: Partial<VectorStatsDeps> = {}): VectorStatsDeps => ({
  collections: () => ({
    'bge-m3': { model: 'bge-m3', enabled: true },
    'gemma-ane': { model: 'embeddinggemma:ane-w8a16', enabled: true, embedder: { dimensions: 768 } },
    nomic: { model: 'nomic-embed-text', enabled: false },
  }),
  primary: () => 'gemma-ane',
  rows: async (key) => ({ 'bge-m3': 703, 'gemma-ane': 95_167 }[key] ?? 0),
  pending: () => ({ 'gemma-ane': 524_191, 'bge-m3': 3 }),
  ...over,
});

test('one entry per configured collection: rows, dims, primary, enabled, pending jobs', async () => {
  const stats = await collectionStats(1000, deps());
  expect(stats).toEqual([
    { key: 'bge-m3', model: 'bge-m3', dims: 1024, rows: 703, primary: false, enabled: true, pending_jobs: 3 },
    { key: 'gemma-ane', model: 'embeddinggemma:ane-w8a16', dims: 768, rows: 95_167, primary: true, enabled: true, pending_jobs: 524_191 },
    { key: 'nomic', model: 'nomic-embed-text', dims: 768, rows: null, primary: false, enabled: false, pending_jobs: 0 },
  ]);
});

test('a collection whose store will not open reports rows null and the error, the others still answer', async () => {
  const stats = await collectionStats(1000, deps({
    rows: async (key) => { if (key === 'gemma-ane') throw new Error('local LanceDB collection is missing'); return 703; },
  }));
  expect(stats.find((c) => c.key === 'gemma-ane')).toMatchObject({ rows: null, error: 'local LanceDB collection is missing', pending_jobs: 524_191 });
  expect(stats.find((c) => c.key === 'bge-m3')?.rows).toBe(703);
});

test('a disabled collection is not opened', async () => {
  const opened: string[] = [];
  await collectionStats(1000, deps({ rows: async (key) => { opened.push(key); return 1; } }));
  expect(opened.sort()).toEqual(['bge-m3', 'gemma-ane']);
});
