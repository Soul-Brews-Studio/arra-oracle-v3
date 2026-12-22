/** #3388: a delete that asked "whose is this id" while it was still free does not remove the vector another space wrote meanwhile. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces, stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('cedar adds a new id while maple deletes it: cedar\'s vector is still there', async () => {
  const held = stampedStore({}, { slowMs: 5, deleteSlowMs: 20 });
  const cedar = runWithTenant('cedar', async () => (await createHostVector('p', true).connect()).addDocuments([{ id: 'memory:new', document: 'cedar text', metadata: {} }]));
  const maple = runWithTenant('maple', async () => (await createHostVector('p', true).connect()).deleteDocuments(['memory:new']));
  const [added, deleted] = await Promise.allSettled([cedar, maple]);
  expect(added.status).toBe('fulfilled');
  // maple either ran first (the id was free: nothing to delete) or second (the id is cedar's: refused); it never removes cedar's vector
  if (deleted.status === 'rejected') expect(deleted.reason.message).toMatch(/another space/);
  expect(held.get('memory:new')?.metadata.tenant_id).toBe('cedar');
});
