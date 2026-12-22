/** #3388: an export that fails or never answers is "no proof", not an error of the write: on a single-user server the default space still writes. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { proxyRemote } from './_proxy-remote.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => env.close());

for (const [name, status] of [['no export route', 404], ['export not supported', 501], ['export fails', 500]] as const) {
  test(`${name} (${status}): the default space of a single-user server writes`, async () => {
    const remote = proxyRemote();
    try {
      remote.state.exportStatus = status;
      await remote.add(undefined, 'memory:d1');
      expect([remote.stamp('memory:d1'), remote.state.exports]).toEqual(['default', 1]);
    } finally { remote.stop(); }
  });
}

test('an export slower than the request timeout: the default space of a single-user server writes', async () => {
  const remote = proxyRemote(200);
  try {
    remote.state.exportSlowMs = 500;
    await remote.add(undefined, 'memory:d1');
    expect(remote.stamp('memory:d1')).toBe('default');
  } finally { remote.stop(); }
});
