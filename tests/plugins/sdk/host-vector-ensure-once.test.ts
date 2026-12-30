/** #3383: ensureCollection runs once per raw cached store, not once per connect() (the indexer daemon connects per batch). */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let ensures = 0;
const none = { ids: [], documents: [], metadatas: [], distances: [] };
const cached = { query: async () => none, addDocuments: async () => {}, ensureCollection: async () => { ensures++; } };
beforeAll(async () => {
  env = await openSdkTestDb();
  setHostVectorBackend({ models: () => ({ m: { collection: 'c', model: 'm' } }), store: async () => cached as any, embedder: () => ({ embed: async (t) => t.map(() => [0]) }) });
});
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('5 connects and writes -> ensureCollection once', async () => {
  const v = createHostVector('indexer-daemon', true);
  for (let i = 0; i < 5; i++) await (await v.connect('m')).addDocuments([{ id: `x${i}`, document: 'd', metadata: {} }]);
  expect(ensures).toBe(1);
});
