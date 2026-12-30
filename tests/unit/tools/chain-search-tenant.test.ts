/** oracle_search_chain (handleChainSearch): hop 2+ neighbours come from a shared cached store and are tenant-filtered (#3383). */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { ctx, dbMod, setup, teardown } from './_read-owner-kit.ts';

beforeEach(async () => {
  await setup();
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const now = Date.now();
  for (const [id, t] of [['maple-1', 'maple'], ['maple-2', 'maple'], ['cedar-1', 'cedar'], ['relic-1', 'relic'], ['dflt-1', 'default'], ['dflt-2', 'default']]) {
    dbMod.db.insert(dbMod.oracleDocuments).values({ id, type: 'learning', sourceFile: `ψ/memory/${id}.md`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: t }).run();
  }
});
afterEach(teardown);

const res = (ids: string[]) => ({ ids, documents: ids.map((i) => `${i.toUpperCase()}-SECRET`), metadatas: ids.map(() => ({ type: 'learning' })), distances: ids.map(() => 0.1) });

async function chain(seed: string, neighbours: string[], tenant?: string): Promise<string> {
  const store: any = { query: async () => res([seed]), queryById: async () => res(neighbours) };
  const { handleChainSearch } = await import('@/tools/chain-search.ts');
  const run = () => handleChainSearch({ ...ctx, vectorStore: store, vectorStatus: 'connected' } as any, { query: 'q', maxHops: 3 } as any);
  return (await (tenant ? runWithTenant(tenant, run) : run())).content[0].text;
}

test('a named tenant: another tenant\'s and a private space\'s neighbour is not returned, its own is', async () => {
  const text = await chain('maple-1', ['cedar-1', 'relic-1', 'maple-2'], 'maple');
  expect(text).not.toContain('CEDAR-1-SECRET');
  expect(text).not.toContain('RELIC-1-SECRET');
  expect(text).toContain('MAPLE-2-SECRET');
});

test('no space header: only the default tenant\'s neighbour is returned', async () => {
  const text = await chain('dflt-1', ['maple-1', 'cedar-1', 'dflt-2']);
  expect(text).not.toContain('MAPLE-1-SECRET');
  expect(text).not.toContain('CEDAR-1-SECRET');
  expect(text).toContain('DFLT-2-SECRET');
});

test('no space header: a private space\'s neighbour is not returned', async () => {
  const text = await chain('dflt-1', ['relic-1', 'dflt-2']);
  expect(text).not.toContain('RELIC-1-SECRET');
  expect(text).toContain('DFLT-2-SECRET');
});
