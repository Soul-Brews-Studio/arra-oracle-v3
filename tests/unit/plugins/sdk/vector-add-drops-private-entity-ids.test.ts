// #3383 backstop: host.vector addDocuments never writes a private document's vector (entity sidecar ids and tenant metadata included).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../../../plugins/sdk/_db.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const saved = process.env.ORACLE_PRIVATE_SPACES;
const written: string[] = [];
beforeAll(async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  env = await openSdkTestDb();
  const ins = env.dbMod.sqlite.prepare("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES (?, ?, 'learning', ?, '[]', 1, 1, 1)");
  ins.run('priv1', 'relic', 'p1.md'); ins.run('pub1', 'default', 'p2.md');
  setHostVectorBackend({
    models: () => ({ m: { collection: 'c', model: 'm' } }) as never,
    store: async () => ({ query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }), addDocuments: async (docs: Array<{ id: string }>) => { written.push(...docs.map((d) => d.id)); } }) as never,
    embedder: (() => { throw new Error('unused'); }) as never,
  });
});
afterAll(() => {
  setHostVectorBackend(null);
  env.close();
  if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved;
});

test('private ids, private entity ids and tenant-tagged metadata are dropped; the rest is written', async () => {
  const store = await createHostVector('x', true).connect('m');
  const doc = (id: string, metadata: Record<string, string> = {}) => ({ id, document: 't', metadata });
  await store.addDocuments([doc('priv1'), doc('priv1:entity:2'), doc('pub1'), doc('pub1:entity:0'), doc('tagged', { tenant_id: 'relic' })]);
  expect(written).toEqual(['pub1', 'pub1:entity:0']);
});
