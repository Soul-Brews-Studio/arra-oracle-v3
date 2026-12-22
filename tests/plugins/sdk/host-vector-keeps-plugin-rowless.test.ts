/** #3383, #3388: a rowless plugin vector (memory:<id>) is read back by the space its metadata tenant_id names; unstamped = default only; other tenants' rows, other stamps and private spaces never. */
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

async function seen(tenant: string | undefined) {
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  const v = createHostVector('memory-tiers', false);
  return runWithTenant(tenant, async () => ({
    search: (await v.search('q')).ids,
    query: (await (await v.connect()).query('q')).ids,
    byId: (await (await v.connect()).queryById('memory:abc')).ids,
  }));
}
const same = (want: string[]) => ({ search: want, query: want, byId: want });

test('named tenant: own rows and its stamped rowless vector; unstamped rowless, other tenants, other stamps and private dropped (#3388)', async () => {
  expect(await seen('maple')).toEqual(same(['maple-1']));
  expect(await seen('cedar')).toEqual(same(['cedar-1', 'memory:cedar-tag']));
});

test('no header and an explicit default read alike: the unstamped rowless vector is the default space\'s', async () => {
  const want = ['memory:abc'];
  expect(await seen(undefined)).toEqual(same(want));
  expect(await seen('default')).toEqual(same(want));
});
