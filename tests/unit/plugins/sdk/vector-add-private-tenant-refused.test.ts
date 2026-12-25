// #3383: host.vector addDocuments from a private space is refused outright (a rowless `memory:x` id cannot be judged by its row).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '@tests/plugins/sdk/_db.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const saved = process.env.ORACLE_PRIVATE_SPACES;
const written: string[] = [];
beforeAll(async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  env = await openSdkTestDb();
  setHostVectorBackend({
    models: () => ({ m: { collection: 'c', model: 'm' } }) as never,
    store: async () => ({ query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }), addDocuments: async (docs: Array<{ id: string }>) => { written.push(...docs.map((d) => d.id)); }, getMetadataByIds: async () => ({ ids: [], metadatas: [] }) }) as never,
    embedder: (() => { throw new Error('unused'); }) as never,
  });
});
afterAll(() => {
  setHostVectorBackend(null);
  env.close();
  if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved;
});

test('from the relic tenant a rowless memory:x id is refused and the store receives nothing', async () => {
  const store = await createHostVector('x', true).connect('m');
  const doc = { id: 'memory:x', document: 'secret', metadata: {} };
  await expect(runWithTenant('relic', () => store.addDocuments([doc]))).rejects.toThrow('private space is keyword-only: no vectors (#3383)');
  expect(written).toEqual([]);
});

test('no tenant (the claim worker) and the default space still write', async () => {
  const store = await createHostVector('x', true).connect('m');
  await store.addDocuments([{ id: 'memory:a', document: 'ok', metadata: {} }]);
  await runWithTenant('default', () => store.addDocuments([{ id: 'memory:b', document: 'ok', metadata: {} }]));
  expect(written).toEqual(['memory:a', 'memory:b']);
});
