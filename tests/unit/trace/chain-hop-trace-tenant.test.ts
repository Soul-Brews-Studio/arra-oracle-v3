// Chain search writes one trace per hop; those traces land in the caller's space, not default (#3369 c).
import { expect, test } from 'bun:test';
import { dbMod, runWithTenant, tenantOf } from '@tests/_support/trace-db-kit.ts';
import type { ToolContext } from '@/tools/types.ts';
import type { VectorQueryResult, VectorStoreAdapter } from '@/vector/types.ts';
const { chainSearch } = await import('@/tools/search/chain.ts');

const now = Date.now();
for (const id of ['seed', 'next']) {
  dbMod.db.insert(dbMod.oracleDocuments).values({ id, type: 'learning', sourceFile: `ψ/${id}.md`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: 'cedar' }).run();
}

const hit = (ids: string[]): VectorQueryResult => ({
  ids,
  distances: ids.map(() => 0.1),
  documents: ids.map((id) => `${id} body`),
  metadatas: ids.map((id) => ({ type: 'learning', source_file: `ψ/memory/learnings/${id}.md` })),
});
const vectorStore: Partial<VectorStoreAdapter> = {
  name: 'mock-hop-tenant',
  query: async () => hit(['seed']),
  queryById: async (id: string) => (id === 'seed' ? hit(['next']) : hit([])),
};
const ctx = { db: dbMod.db, sqlite: dbMod.sqlite, repoRoot: '/tmp', vectorStore: vectorStore as VectorStoreAdapter, vectorStatus: 'connected', version: 'test' } as ToolContext;

test('every hop trace of a chain search run in cedar is stored in cedar', async () => {
  const result = await runWithTenant('cedar', () => chainSearch(ctx, { seedQuery: 'seed', maxHops: 2 }));
  expect(result.traceIds.length).toBeGreaterThan(0);
  for (const id of result.traceIds) expect(tenantOf(id)).toBe('cedar');
});
