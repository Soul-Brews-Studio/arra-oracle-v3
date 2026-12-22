/** #3383: host.vector reads the shared cached store, so a named tenant sees only its own ids and nobody sees a private space. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const rows = ['cedar-1', 'maple-1', 'relic-1'];
const all = { ids: rows, documents: ['c', 'm', 'r'], metadatas: rows.map(() => ({})), distances: [0.1, 0.2, 0.3] };
beforeAll(async () => {
  env = await openSdkTestDb();
  const now = Date.now();
  for (const id of ['cedar', 'maple', 'relic']) {
    env.dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, id, 'active', now, now);
  }
  for (const id of rows) {
    env.dbMod.db.insert(env.dbMod.oracleDocuments).values({
      id, tenantId: id.split('-')[0], type: 'learning', sourceFile: `ψ/${id}.md`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now,
    }).run();
  }
  setHostVectorBackend({
    models: () => ({ 'bge-m3': { collection: 'c', model: 'm' } }),
    store: async () => ({ query: async () => all, queryById: async () => all, addDocuments: async () => {} }),
    embedder: () => ({ embed: async (t) => t.map(() => [0]) }),
  });
});
afterAll(() => { setHostVectorBackend(null); env.close(); });

async function inTenant<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  return runWithTenant(id, fn);
}

test('search / connect().query / queryById: a named tenant gets only its own ids', async () => {
  const vector = createHostVector('p', false);
  const got = await inTenant('cedar', async () => ({
    search: (await vector.search('q')).ids,
    query: (await (await vector.connect()).query('q')).ids,
    byId: (await (await vector.connect()).queryById('cedar-1')).ids,
  }));
  expect(got).toEqual({ search: ['cedar-1'], query: ['cedar-1'], byId: ['cedar-1'] });
});

test('no tenant context (default reader): other tenants and the private space are hidden', async () => {
  expect((await createHostVector('p', false).search('q')).ids).toEqual([]);
});
