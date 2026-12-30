/** #3388: host.vector deleteDocuments never drops an id whose document row another space (or a private space) owns. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const deleted: string[][] = [];
beforeAll(async () => {
  env = await openSdkTestDb();
  const now = Date.now();
  for (const id of ['cedar', 'maple']) {
    env.dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, id, 'active', now, now);
  }
  for (const id of ['maple-1', 'cedar-1']) {
    env.dbMod.db.insert(env.dbMod.oracleDocuments).values({
      id, tenantId: id.split('-')[0], type: 'learning', sourceFile: `ψ/${id}.md`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now,
    }).run();
  }
  setHostVectorBackend({
    models: () => ({ m: { collection: 'c', model: 'm' } }),
    store: async () => ({
      query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }),
      addDocuments: async () => {},
      deleteDocuments: async (ids: string[]) => { deleted.push(ids); },
      getMetadataByIds: async (ids: string[]) => ({ ids: ids.filter((id) => id === 'memory:abc'), metadatas: ids.filter((id) => id === 'memory:abc').map(() => ({ tenant_id: 'maple' })) }),
    }),
    embedder: () => ({ embed: async (t) => t.map(() => [0]) }),
  });
});
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('a plugin inside maple cannot delete cedar-1; nothing is deleted, even for the ids maple owns in the same call', async () => {
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  const store = await runWithTenant('maple', () => createHostVector('p', true).connect());
  await expect(runWithTenant('maple', () => store.deleteDocuments(['maple-1', 'cedar-1']))).rejects.toThrow(/another space/);
  expect(deleted).toEqual([]);
});

test('maple deletes its own row and the rowless vector its stamp owns', async () => {
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  const store = await runWithTenant('maple', () => createHostVector('p', true).connect());
  await runWithTenant('maple', () => store.deleteDocuments(['maple-1', 'memory:abc']));
  expect(deleted).toEqual([['maple-1', 'memory:abc']]);
});

test('a chunk or entity vector of another space is refused too; its base row decides', async () => {
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  const store = await runWithTenant('maple', () => createHostVector('p', true).connect());
  deleted.length = 0;
  await expect(runWithTenant('maple', () => store.deleteDocuments(['cedar-1__chunk_0']))).rejects.toThrow(/another space/);
  await expect(runWithTenant('maple', () => store.deleteDocuments(['cedar-1__chunk_2:entity:x']))).rejects.toThrow(/another space/);
  expect(deleted).toEqual([]);
  await runWithTenant('maple', () => store.deleteDocuments(['maple-1__chunk_0']));
  expect(deleted).toEqual([['maple-1__chunk_0']]);
});
