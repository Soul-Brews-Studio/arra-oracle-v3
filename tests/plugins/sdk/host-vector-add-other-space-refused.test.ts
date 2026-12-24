/** #3388: host.vector addDocuments replaces what is stored under an id, so it never writes over a vector another space owns. */
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { seedSpaces, stampedStore } from './_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let held: ReturnType<typeof stampedStore>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
beforeEach(() => { held = stampedStore({ 'memory:c2': { tenant_id: 'cedar' }, 'cedar-1': { tenant_id: 'cedar' }, 'memory:d1': {} }); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

const add = (tenant: string | undefined, ids: string[]) => runWithTenant(tenant, async () =>
  (await createHostVector('p', true).connect()).addDocuments(ids.map((id) => ({ id, document: `${tenant ?? 'host'} text`, metadata: {} }))));
const owner = (id: string) => [held.get(id)?.document, held.get(id)?.metadata.tenant_id];

test('a named space cannot write over another space\'s rowless vector, its document\'s vector, or the default space\'s', async () => {
  await expect(add('maple', ['memory:c2'])).rejects.toThrow(/another space/);
  await expect(add('maple', ['cedar-1'])).rejects.toThrow(/another space/);
  await expect(add('maple', ['cedar-1__chunk_0'])).rejects.toThrow(/another space/);
  await expect(add('maple', ['memory:new', 'memory:d1'])).rejects.toThrow(/another space/);
  expect(owner('memory:c2')).toEqual(['seed memory:c2', 'cedar']);
  expect(owner('cedar-1')).toEqual(['seed cedar-1', 'cedar']);
  expect(owner('memory:d1')).toEqual(['seed memory:d1', undefined]);
  expect(held.has('memory:new')).toBe(false); // nothing of a refused call is written
});

test('the default space cannot write over a named space\'s vector', async () => {
  await expect(add(undefined, ['memory:c2'])).rejects.toThrow(/another space/);
  await expect(add('default', ['cedar-1'])).rejects.toThrow(/another space/);
  expect(owner('memory:c2')).toEqual(['seed memory:c2', 'cedar']);
});

test('each space writes new ids and rewrites its own', async () => {
  await add('cedar', ['memory:c2', 'cedar-1', 'memory:c9']);
  expect(owner('memory:c2')).toEqual(['cedar text', 'cedar']);
  expect(owner('memory:c9')).toEqual(['cedar text', 'cedar']);
  await add(undefined, ['memory:d1', 'memory:d9']);
  expect(owner('memory:d1')).toEqual(['host text', 'default']); // the default space's vectors are stamped too
  expect(held.has('memory:d9')).toBe(true);
});

test('a store that cannot read metadata by id: no space writes a rowless id on a server with named spaces; a document\'s vector still can', async () => {
  held = stampedStore({}, { readsById: false });
  await expect(add('maple', ['memory:m1'])).rejects.toThrow(/cannot say whose/);
  await expect(add(undefined, ['memory:d1'])).rejects.toThrow(/cannot say whose/);
  await expect(add('default', ['doc-widget', 'memory:d1'])).rejects.toThrow(/cannot say whose/);
  await add('maple', ['maple-1']);
  await add(undefined, ['doc-widget', 'doc-widget__chunk_0']);
  expect([...held.keys()]).toEqual(['maple-1', 'doc-widget', 'doc-widget__chunk_0']);
});
