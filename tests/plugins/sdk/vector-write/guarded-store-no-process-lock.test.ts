/** #3388: a store that checks inside its own write transaction is not put behind the in-process lock: two calls are in the
 *  store at once (its transaction orders them), and neither waits for a slow write to another store. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import type { StoredGuard } from '@/vector/adapter.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('two calls overlap inside a guarded store; the guard still runs for each', async () => {
  let inside = 0, most = 0, guards = 0;
  const store = {
    name: 'sqlite-vec',
    query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }),
    addDocuments: async () => { throw new Error('the plain write must not be used'); },
    addDocumentsGuarded: async (_docs: unknown[], guard: StoredGuard) => {
      inside++; most = Math.max(most, inside);
      await new Promise((resolve) => setTimeout(resolve, 15)); // the store's own embedding time
      guard(() => { guards++; return { ids: [], metadatas: [] }; });
      inside--;
    },
  };
  setHostVectorBackend({ models: () => ({ m: { collection: 'c', model: 'm' } }), store: async () => store as never, embedder: () => ({ embed: async (t) => t.map(() => [0]) }) });
  const add = (tenant: string, id: string) => runWithTenant(tenant, async () => (await createHostVector('p', true).connect()).addDocuments([{ id, document: 'text', metadata: {} }]));
  await Promise.all([add('cedar', 'memory:c1'), add('maple', 'memory:m1')]);
  expect([most, guards]).toEqual([2, 2]);
});
