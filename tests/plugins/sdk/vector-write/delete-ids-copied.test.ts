/** #3388: the ids a delete was checked with are the ids it deletes. A caller that changes its array while the call runs does
 *  not get another space's vector removed. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces, stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('the array is swapped to cedar\'s id after the check began: cedar\'s vector stays', async () => {
  const held = stampedStore({ 'memory:c1': { tenant_id: 'cedar' }, 'memory:m1': { tenant_id: 'maple' } }, { slowMs: 10 });
  await runWithTenant('maple', async () => {
    const store = await createHostVector('p', true).connect();
    const ids = ['memory:m1'];
    const pending = store.deleteDocuments(ids);
    ids[0] = 'memory:c1'; // while the ownership read is still under way
    await pending;
  });
  expect([...held.keys()]).toEqual(['memory:c1']);
});
