/** #3388: a space this server knows only by its vectors (no token, no document, no tenants row yet) is still another space:
 *  the default space cannot take its rowless vector on the proxy store, and the server remembers the space. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { proxyRemote } from './_proxy-remote.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let remote: ReturnType<typeof proxyRemote>;
beforeAll(async () => { env = await openSdkTestDb(); remote = proxyRemote(); });
afterAll(() => { remote.stop(); env.close(); });

test('cedar writes its first rowless vector; a no-header add of that id is refused', async () => {
  await remote.add('cedar', 'memory:c1');
  await expect(remote.add(undefined, 'memory:c1')).rejects.toThrow(/another space/);
  expect([remote.held.get('memory:c1')?.document, remote.stamp('memory:c1')]).toEqual(['cedar text', 'cedar']);
});

test('the space is remembered: once the store is too large to read whole, the default space is refused, not waved through', async () => {
  expect(env.dbMod.sqlite.prepare("SELECT status FROM tenants WHERE id = 'cedar'").get()).toEqual({ status: 'active' });
  remote.state.stats = { count: 5000 };
  try {
    await expect(remote.add(undefined, 'memory:c1')).rejects.toThrow(/cannot say whose/);
    await expect(remote.add(undefined, 'memory:new')).rejects.toThrow(/cannot say whose/);
  } finally { remote.state.stats = null; }
  expect(remote.stamp('memory:c1')).toBe('cedar');
});
