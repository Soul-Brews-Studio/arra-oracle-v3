/** #3383: a plugin's own rowless vectors (memory:<id>) survive a named tenant; other tenants' rows, tagged vectors and private spaces do not. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const ids = ['memory:abc', 'maple-1', 'cedar-1', 'relic-1', 'memory:cedar-tag', 'memory:relic-tag'];
const metadatas = [{}, {}, {}, {}, { tenant_id: 'cedar' }, { tenant_id: 'relic' }];
const all = { ids, documents: ids.map(() => 'd'), metadatas, distances: ids.map((_, i) => i / 10) };
beforeAll(async () => {
  env = await openSdkTestDb();
  const now = Date.now();
  for (const id of ['cedar', 'maple', 'relic']) {
    env.dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, id, 'active', now, now);
  }
  for (const id of ['maple-1', 'cedar-1', 'relic-1']) {
    env.dbMod.db.insert(env.dbMod.oracleDocuments).values({
      id, tenantId: id.split('-')[0], type: 'learning', sourceFile: `ψ/${id}.md`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now,
    }).run();
  }
  setHostVectorBackend({
    models: () => ({ m: { collection: 'c', model: 'm' } }),
    store: async () => ({ query: async () => all, queryById: async () => all, addDocuments: async () => {} }),
    embedder: () => ({ embed: async (t) => t.map(() => [0]) }),
  });
});
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('named tenant: own rows and rowless kept; other tenants, tagged and private dropped', async () => {
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  const v = createHostVector('memory-tiers', false);
  const got = await runWithTenant('maple', async () => ({
    search: (await v.search('q')).ids,
    query: (await (await v.connect()).query('q')).ids,
    byId: (await (await v.connect()).queryById('memory:abc')).ids,
  }));
  const want = ['memory:abc', 'maple-1'];
  expect(got).toEqual({ search: want, query: want, byId: want });
});
