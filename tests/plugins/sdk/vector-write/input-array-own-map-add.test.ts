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

for (const kind of ['sqlite-vec', 'lancedb'] as const) test(`${kind}: an input array with its own map() cannot swap in a document of another space after the check`, async () => {
  const store = await realStore(kind);
  await add('cedar', 'memory:v');
  const real = [{ id: 'memory:free', document: 'mine', metadata: {} }];
  const other = [{ id: 'memory:v', document: 'taken', metadata: { tenant_id: 'maple' } }];
  // each later map() of the array answers something else: free ids for the check, the other space's document for the store
  const last: any = [...other]; last.map = () => ['memory:free'];
  const middle: any = [{}]; middle.map = () => last;
  const ownMap: any = [...real]; let calls = 0; ownMap.map = () => (calls++ === 0 ? ['memory:free'] : middle);
  class Swapped extends Array { map(fn: never): never { return other.map(fn) as never; } }
  for (const given of [ownMap, Swapped.from(real)]) await maple((s) => s.addDocuments(given));
  expect(await stored(store, ['memory:v', 'memory:free'])).toEqual({ 'memory:v': 'cedar', 'memory:free': 'maple' });
  expect((await store.query('q', 5)).documents.sort()).toEqual(['cedar text', 'mine']);
  await store.close();
});
