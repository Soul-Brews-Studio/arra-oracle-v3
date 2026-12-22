/** #3388: a stored stamp that names another space refuses the write also on a server that knows no other space (a store an
 *  older build or another server filled), and that space is known from then on. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { add, del, realStore, stored } from './_real-store.ts';
import { proxyRemote } from './_proxy-remote.ts';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { otherSpacesExist } from '@/plugins/sdk/vector-other-spaces.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => { setHostVectorBackend(null); env.close(); });
const forget = () => env.dbMod.sqlite.prepare("DELETE FROM tenants WHERE id <> 'default'").run();

for (const kind of ['sqlite-vec', 'lancedb'] as const) test(`${kind}: the default space of a single-user server cannot take a vector stamped for another space`, async () => {
  forget();
  const store = await realStore(kind);
  await store.ensureCollection();
  await store.addDocuments([{ id: 'memory:c9', document: 'theirs', metadata: { tenant_id: 'Cedar' }, vector: [1, 0, 0, 0] }]);
  expect(otherSpacesExist()).toBe(false);
  await expect(add(undefined, 'memory:c9')).rejects.toThrow(/another space/);
  await expect(del(undefined, ['memory:c9'])).rejects.toThrow(/another space/);
  expect(await stored(store, ['memory:c9'])).toEqual({ 'memory:c9': 'Cedar' });
  expect(otherSpacesExist()).toBe(true); // cedar is remembered
  await store.close();
});

test('the proxy store, read whole: the same refusal, and the space is remembered', async () => {
  forget();
  const remote = proxyRemote();
  try {
    remote.seed('memory:c9', 'cedar');
    expect(otherSpacesExist()).toBe(false);
    await expect(remote.add(undefined, 'memory:c9')).rejects.toThrow(/another space/);
    expect([remote.stamp('memory:c9'), otherSpacesExist()]).toEqual(['cedar', true]);
  } finally { remote.stop(); }
});
