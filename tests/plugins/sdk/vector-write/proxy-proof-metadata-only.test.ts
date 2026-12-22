/** #3388: the proof read of the proxy store asks for metadata only and happens once per call, however many ids the call brings. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces } from '../_stamped-store.ts';
import { proxyRemote } from './_proxy-remote.ts';
import { createHostVector } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => env.close());

test('a batch of 50 ids: one export, with fields=metadata', async () => {
  const remote = proxyRemote();
  try {
    for (let i = 0; i < 20; i++) remote.seed(`memory:s${i}`, 'cedar');
    const docs = Array.from({ length: 50 }, (_, i) => ({ id: `memory:m${i}`, document: 'x', metadata: {} }));
    await runWithTenant('maple', async () => (await createHostVector('p', true).connect('a')).addDocuments(docs));
    expect(remote.state.asked).toEqual(['?limit=21&fields=metadata']);
    expect(remote.held.size).toBe(70);
  } finally { remote.stop(); }
});
