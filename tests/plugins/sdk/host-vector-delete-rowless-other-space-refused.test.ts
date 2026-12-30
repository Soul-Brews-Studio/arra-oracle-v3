/** #3388: host.vector deleteDocuments never drops a vector with no document row (`memory:<id>`) that another space's stamp owns. */
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { seedSpaces, stampedStore } from './_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let held: ReturnType<typeof stampedStore>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
beforeEach(() => { held = stampedStore({ 'memory:c1': { tenant_id: 'cedar' }, 'memory:m1': { tenant_id: 'maple' }, 'memory:d1': {}, 'memory:d2': { tenant_id: 'default' } }); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

const del = (tenant: string | undefined, ids: string[]) => runWithTenant(tenant, async () => (await createHostVector('p', true).connect()).deleteDocuments(ids));

test('a named space cannot delete another space\'s stamped rowless vector, nor the default space\'s unstamped one', async () => {
  await expect(del('maple', ['memory:c1'])).rejects.toThrow(/another space/);
  await expect(del('maple', ['memory:d1'])).rejects.toThrow(/another space/);
  await expect(del('maple', ['memory:m1', 'memory:d2'])).rejects.toThrow(/another space/);
  expect([...held.keys()]).toEqual(['memory:c1', 'memory:m1', 'memory:d1', 'memory:d2']);
});

test('no header and an explicit default cannot delete a named space\'s stamped rowless vector', async () => {
  await expect(del(undefined, ['memory:c1'])).rejects.toThrow(/another space/);
  await expect(del('default', ['memory:d1', 'memory:m1'])).rejects.toThrow(/another space/);
  expect(held.size).toBe(4);
});

test('each space deletes its own rowless vectors; an id that is not stored is nobody\'s', async () => {
  await del('maple', ['memory:m1', 'memory:never-stored', 'maple-1']);
  await del(undefined, ['memory:d1', 'memory:d2']);
  expect([...held.keys()]).toEqual(['memory:c1']);
});

test('a store that cannot read metadata by id: every space is refused a rowless id on a server with named spaces', async () => {
  held = stampedStore({ 'memory:x': {} }, { readsById: false });
  await expect(del('maple', ['memory:x'])).rejects.toThrow(/cannot say whose/);
  await expect(del(undefined, ['memory:x'])).rejects.toThrow(/cannot say whose/);
  await expect(del('default', ['memory:x'])).rejects.toThrow(/cannot say whose/);
  expect(held.size).toBe(1);
  await del('maple', ['maple-1']); // an id with its own row needs no stamp
  await del(undefined, ['doc-widget']);
});
