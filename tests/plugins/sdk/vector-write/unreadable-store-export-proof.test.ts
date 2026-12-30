/** #3388: a store with no by-id read but a whole export (the proxy store) proves ownership when the export holds every row; a partial export proves nothing. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces, stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); }); // cedar and maple exist: this is not a single-user server
afterAll(() => { setHostVectorBackend(null); env.close(); });

const connect = (tenant: string | undefined) => runWithTenant(tenant, () => createHostVector('memory-tiers', true).connect());
const add = async (tenant: string | undefined, id: string) => runWithTenant(tenant, async () => (await connect(tenant)).addDocuments([{ id, document: `${tenant ?? 'default'} text`, metadata: {} }]));
const del = async (tenant: string | undefined, id: string) => runWithTenant(tenant, async () => (await connect(tenant)).deleteDocuments([id]));

test('whole export: the default space adds, updates and deletes its own; a named space\'s id is refused', async () => {
  const held = stampedStore({ 'memory:c1': { tenant_id: 'cedar' }, 'memory:d1': {} }, { readsById: false, exports: true });
  await add(undefined, 'memory:d2');
  await add(undefined, 'memory:d1');
  expect(held.get('memory:d1')).toMatchObject({ document: 'default text', metadata: { tenant_id: 'default' } });
  await expect(add(undefined, 'memory:c1')).rejects.toThrow(/another space/);
  await expect(del('default', 'memory:c1')).rejects.toThrow(/another space/);
  await del(undefined, 'memory:d2');
  expect([...held.keys()]).toEqual(['memory:c1', 'memory:d1']);
});

test('whole export: a named space writes and deletes its own rowless ids too', async () => {
  const held = stampedStore({ 'memory:d1': {} }, { readsById: false, exports: true });
  await add('maple', 'memory:m1');
  await expect(add('maple', 'memory:d1')).rejects.toThrow(/another space/);
  await del('maple', 'memory:m1');
  expect([...held.keys()]).toEqual(['memory:d1']);
});

test('an export that is cut short proves nothing: every space is refused', async () => {
  const held = stampedStore({ 'memory:d1': {}, 'memory:d2': {}, 'memory:c1': { tenant_id: 'cedar' } }, { readsById: false, exports: true, exportCap: 2 });
  await expect(add(undefined, 'memory:c1')).rejects.toThrow(/cannot say whose/);
  await expect(del(undefined, 'memory:d1')).rejects.toThrow(/cannot say whose/);
  await expect(add('cedar', 'memory:c9')).rejects.toThrow(/cannot say whose/);
  expect(held.size).toBe(3);
});
