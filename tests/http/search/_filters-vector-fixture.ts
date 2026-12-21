/**
 * Vector mode with the filter corpus: a fake store that ranks 400 unrelated notes (another org, type learning) BEFORE
 * the seeded ones and honours `k`, so a filtered search finds its notes only if the store is asked again, wider.
 * Config and the mocked factory come from setupMultiFixture (a real vector-server.json in a temp data dir).
 */
import { mock } from 'bun:test';
import * as realFactory from '@/vector/factory.ts';
import { SEED, seedDocuments, writeOwnerTypes } from '@tests/_support/search-filters-seed.ts';
import { setupMultiFixture } from './_multi-fixture.ts';

export const NOISE = 400;
const noise = Array.from({ length: NOISE }, (_, i) => ({ id: `noise-${i}`, type: 'learning', project: 'github.com/noise/n', concepts: [] as string[] }));

export const fixture = setupMultiFixture();
writeOwnerTypes(fixture.dir);
const { sqlite } = await import('@/db/index.ts');
seedDocuments(sqlite, [...noise, ...SEED]);

export const asked: number[] = [];
const ranked = [...noise, ...SEED].map((d, i) => ({ id: d.id, type: d.type, distance: 0.05 + i * 0.001 }));
const store = {
  query: async (_q: string, k: number, where?: { type?: string }) => {
    asked.push(k);
    const hit = ranked.filter((h) => !where?.type || h.type === where.type).slice(0, k); // a store honours `where`
    return {
      ids: hit.map((h) => h.id), distances: hit.map((h) => h.distance),
      documents: hit.map((h) => `text of ${h.id}`), metadatas: hit.map((h) => ({ type: h.type, source_file: `ψ/${h.id}.md` })),
    };
  },
  getStats: async () => ({ count: ranked.length }),
};
mock.module('@/vector/factory.ts', () => ({ ...realFactory, ensureVectorStoreConnected: async () => store }));

export { sqlite, store };
