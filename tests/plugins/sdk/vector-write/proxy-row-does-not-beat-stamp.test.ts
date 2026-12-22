/** #3388: on a store that is read whole (the proxy store) the stored stamps are read for every call, so a document row under an
 *  id does not hand over a vector another space's stamp names, with or without a rowless id in the same call. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces } from '../_stamped-store.ts';
import { proxyRemote } from './_proxy-remote.ts';
import { createHostVector } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => env.close());

test('maple has the row, the stored vector says cedar: refused on the proxy store', async () => {
  const remote = proxyRemote();
  try {
    remote.seed('maple-1', 'cedar');
    await expect(remote.add('maple', 'maple-1')).rejects.toThrow(/another space/);
    const both = [{ id: 'maple-1', document: 'x', metadata: {} }, { id: 'memory:m2', document: 'x', metadata: {} }];
    await expect(runWithTenant('maple', async () => (await createHostVector('p', true).connect('a')).addDocuments(both))).rejects.toThrow(/another space/);
    expect([remote.held.get('maple-1')?.document, remote.held.has('memory:m2')]).toEqual(['seed maple-1', false]);
    remote.seed('maple-1__chunk_0');
    await remote.add('maple', 'maple-1__chunk_0'); // an unstamped vector of its own row is still its to write
    expect(remote.stamp('maple-1__chunk_0')).toBe('maple');
  } finally { remote.stop(); }
});
