/** #3388: on a store that takes a ready vector (LanceDB) the documents are embedded BEFORE the write lock is taken, so a slow
 *  embedder does not hold every other vector write back. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';

type Doc = { id: string; document: string; metadata: Record<string, string | number>; vector?: number[] };
let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('a slow embedding does not block a write that brings its own vector; the store gets the vector ready-made', async () => {
  const log: string[] = [];
  const written: Doc[] = [];
  const store = {
    name: 'lancedb',
    query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }),
    getMetadataByIds: async () => ({ ids: [], metadatas: [] }),
    addDocuments: async (docs: Doc[]) => { for (const d of docs) { log.push(`stored ${d.id}`); written.push(d); } },
  };
  const embedder = { embed: async (texts: string[]) => { log.push('embed starts'); await new Promise((resolve) => setTimeout(resolve, 30)); log.push('embed ends'); return texts.map(() => [0.5, 0.5]); } };
  setHostVectorBackend({ models: () => ({ m: { collection: 'c', model: 'm', adapter: 'lancedb' } }), store: async () => store as never, embedder: () => embedder });
  const vector = await createHostVector('p', true).connect();
  const slow = vector.addDocuments([{ id: 'memory:slow', document: 'needs embedding', metadata: {} }]);
  const fast = vector.addDocuments([{ id: 'memory:fast', document: 'ready', metadata: {}, vector: [1, 0] }]);
  await Promise.all([slow, fast]);
  expect(log).toEqual(['embed starts', 'stored memory:fast', 'embed ends', 'stored memory:slow']);
  expect(written.find((d) => d.id === 'memory:slow')?.vector).toEqual([0.5, 0.5]);
  expect(written.find((d) => d.id === 'memory:fast')?.vector).toEqual([1, 0]);
});
