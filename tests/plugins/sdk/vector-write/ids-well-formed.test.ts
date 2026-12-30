/** #3388: an id is a plain, well-formed string. A lone surrogate (stored as U+FFFD: checked as one id, saved as another) or a
 *  String object refuses the whole call, on add and on delete, and nothing is written. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces, stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => { setHostVectorBackend(null); env.close(); });
const lone = `memory:${String.fromCharCode(0xd800)}`;
const connect = () => createHostVector('p', true).connect();

test('add: a lone surrogate, a String object, an empty id or a number refuses the batch', async () => {
  const held = stampedStore({ 'memory:\ufffd': { tenant_id: 'cedar' }, 'memory:v': { tenant_id: 'cedar' } });
  for (const id of [lone, new String('memory:v'), '', 7]) {
    await expect(runWithTenant('maple', async () => (await connect()).addDocuments([{ id: 'memory:ok', document: 'a', metadata: {} }, { id: id as string, document: 'b', metadata: {} }])))
      .rejects.toThrow(/well-formed string; nothing was written/);
  }
  expect([...held.keys()]).toEqual(['memory:\ufffd', 'memory:v']);
  expect(held.get('memory:v')?.metadata.tenant_id).toBe('cedar');
});

test('delete: the same ids are refused; a well-formed id with an emoji is fine', async () => {
  const held = stampedStore({ 'memory:\ufffd': { tenant_id: 'cedar' } });
  await expect(runWithTenant('maple', async () => (await connect()).deleteDocuments([lone]))).rejects.toThrow(/well-formed string; nothing was deleted/);
  await runWithTenant('maple', async () => { const store = await connect(); await store.addDocuments([{ id: 'memory:🙂', document: 'a', metadata: {} }]); await store.deleteDocuments(['memory:🙂']); });
  expect([...held.keys()]).toEqual(['memory:\ufffd']);
});
