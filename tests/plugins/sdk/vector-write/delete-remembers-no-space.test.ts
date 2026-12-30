/** #3388: a delete never makes a space known: deleting an id that is not stored leaves no tenants row behind. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { stampedStore } from '../_stamped-store.ts';
import { del, realStore } from './_real-store.ts';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => { setHostVectorBackend(null); env.close(); });
const tenants = () => env.dbMod.sqlite.prepare('SELECT id FROM tenants ORDER BY id').all().map((row: any) => row.id);

test('a delete of an id that does not exist writes no tenants row (sqlite-vec, LanceDB, a store read by id)', async () => {
  const before = tenants();
  for (const kind of ['sqlite-vec', 'lancedb'] as const) {
    const store = await realStore(kind);
    await store.ensureCollection();
    await del('oak', ['memory:none']);
    await store.close();
  }
  stampedStore({});
  await del('oak', ['memory:none']);
  expect(tenants()).toEqual(before);
});
