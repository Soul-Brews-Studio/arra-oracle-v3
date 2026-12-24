/** #3388: a document's id is read once; a getter that answers another id the second time changes nothing. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces } from '../_stamped-store.ts';
import { add, realStore, stored } from './_real-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

for (const kind of ['sqlite-vec', 'lancedb'] as const) test(`${kind}: the id that was checked is the id that is written`, async () => {
  const store = await realStore(kind);
  await add('cedar', 'memory:v');
  let reads = 0;
  const doc = { get id() { return reads++ === 0 ? 'memory:free' : 'memory:v'; }, document: 'mine', metadata: {} };
  await runWithTenant('maple', async () => (await createHostVector('p', true).connect()).addDocuments([doc]));
  expect(reads).toBe(1);
  expect(await stored(store, ['memory:v', 'memory:free'])).toEqual({ 'memory:v': 'cedar', 'memory:free': 'maple' });
  await store.close();
});
