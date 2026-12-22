/** #3388: an export that fails is "no proof": on a server with another space a rowless write is refused for every space, as for any unproven store. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces } from '../_stamped-store.ts';
import { proxyRemote } from './_proxy-remote.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => env.close());

for (const status of [404, 501, 500, 0]) {
  test(`export ${status || 'slower than the timeout'}: a rowless write is refused, nothing is written`, async () => {
    const remote = proxyRemote(200);
    try {
      if (status) remote.state.exportStatus = status; else remote.state.exportSlowMs = 500;
      await expect(remote.add(undefined, 'memory:d1')).rejects.toThrow(/cannot say whose/);
      await expect(remote.add('maple', 'memory:m1')).rejects.toThrow(/cannot say whose/);
      expect(remote.held.size).toBe(0);
    } finally { remote.stop(); }
  });
}
