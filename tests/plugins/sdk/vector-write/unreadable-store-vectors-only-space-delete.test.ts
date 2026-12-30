/** #3388: on a store with no by-id read, a space known only by its vectors keeps them: a no-header delete of its id is refused
 *  by the stored stamp (the store is read whole first), not waved through because the database names no other space. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

const NAMES = ['ORACLE_TENANT_TOKENS', 'ORACLE_TENANT_API_KEYS', 'ORACLE_PRIVATE_SPACES'] as const;
const saved = NAMES.map((name) => [name, process.env[name]] as const);
let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { for (const name of NAMES) delete process.env[name]; env = await openSdkTestDb(); });
afterAll(() => {
  setHostVectorBackend(null); env.close();
  for (const [name, value] of saved) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
});

test('the stored stamp names cedar: the default space neither deletes nor rewrites it; its own id still goes', async () => {
  const held = stampedStore({ 'memory:c1': { tenant_id: 'cedar' }, 'memory:d1': {} }, { readsById: false, exports: true });
  const store = await createHostVector('memory-tiers', true).connect();
  await expect(store.deleteDocuments(['memory:c1'])).rejects.toThrow(/another space/);
  await expect(runWithTenant('default', () => store.addDocuments([{ id: 'memory:c1', document: 'mine', metadata: {} }]))).rejects.toThrow(/another space/);
  await store.deleteDocuments(['memory:d1']);
  expect([...held.keys()]).toEqual(['memory:c1']);
  expect(held.get('memory:c1')?.metadata.tenant_id).toBe('cedar');
});
