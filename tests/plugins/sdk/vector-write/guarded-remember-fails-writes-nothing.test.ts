/** #3388: on a store with its own transaction (sqlite-vec) a new space is remembered before its first vector is written: when
 *  that cannot be done the call fails and no vector is stored. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { add, realStore, stored } from './_real-store.ts';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('the tenants row cannot be written: the add is rejected and the store holds nothing under the id', async () => {
  const store = await realStore('sqlite-vec');
  env.dbMod.sqlite.exec("CREATE TRIGGER no_birch BEFORE INSERT ON tenants WHEN NEW.id = 'birch' BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  try {
    await expect(add('birch', 'memory:b1')).rejects.toThrow(/disk full/);
    expect(await stored(store, ['memory:b1'])).toEqual({});
  } finally { env.dbMod.sqlite.exec('DROP TRIGGER no_birch'); }
  await add('birch', 'memory:b1');
  expect(await stored(store, ['memory:b1'])).toEqual({ 'memory:b1': 'birch' });
  expect(env.dbMod.sqlite.prepare("SELECT id FROM tenants WHERE id = 'birch'").all()).toEqual([{ id: 'birch' }]);
  await store.close();
});
