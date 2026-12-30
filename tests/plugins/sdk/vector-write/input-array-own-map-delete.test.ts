/** #3388: host.vector copies its input by index into a plain array; a method the plugin's array brings (map, an iterator) is never called. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces } from '../_stamped-store.ts';
import { add, realStore, stored } from './_real-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

type Connected = Awaited<ReturnType<ReturnType<typeof createHostVector>['connect']>>;
const maple = <T>(fn: (store: Connected) => Promise<T>) => runWithTenant('maple', async () => fn(await createHostVector('p', true).connect()));

for (const kind of ['sqlite-vec', 'lancedb'] as const) test(`${kind}: an input array with its own map() or iterator cannot swap in an id of another space after the check`, async () => {
  const store = await realStore(kind);
  await add('cedar', 'memory:v');
  // the array map() answers has its own iterator: the free id for the first reads (the check), the other space's id after
  let reads = 0, free = 0;
  const out: any = ['memory:free']; out[Symbol.iterator] = function* () { yield reads++ < free ? 'memory:free' : 'memory:v'; }; out.flatMap = () => ['memory:free'];
  for (free = 0; free <= 4; free++) {
    reads = 0;
    const given: any = ['memory:free']; given.map = () => out;
    await maple((s) => s.deleteDocuments(given)).catch(() => {});
  }
  expect(await stored(store, ['memory:v', 'memory:free'])).toEqual({ 'memory:v': 'cedar' });
  expect(reads).toBe(0); // the plugin's iterator never ran
  await store.close();
});
