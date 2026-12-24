/** #3388: an add that is refused does not make the calling space known: only an allowed add of a rowless id writes its tenants row. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { add, realStore, stored } from './_real-store.ts';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => { setHostVectorBackend(null); env.close(); });
const known = (id: string) => env.dbMod.sqlite.prepare('SELECT 1 FROM tenants WHERE id = ?').get(id) !== null;

for (const kind of ['sqlite-vec', 'lancedb'] as const) test(`${kind}: a refused add leaves no row for the caller; its first allowed add does`, async () => {
  const store = await realStore(kind);
  const who = `oak-${kind === 'lancedb' ? 'l' : 's'}`;
  await add(undefined, 'memory:d1');
  await expect(add(who, 'memory:d1')).rejects.toThrow(/another space/);
  expect(known(who)).toBe(false);
  await add(who, 'memory:o1');
  expect([known(who), await stored(store, ['memory:o1'])]).toEqual([true, { 'memory:o1': who }]);
  await store.close();
});
