// Bun sends a request to 127.0.0.1 through the proxy the environment names as well, unless NO_PROXY covers it. A token for a server on this machine must not go there.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { MASTER, threeServers } from './kit.ts';
import { SENDERS } from './senders.ts';

let on: ReturnType<typeof threeServers>;
beforeEach(() => { on = threeServers(); });
afterEach(() => on.stop());

for (const [who, send] of Object.entries(SENDERS)) {
  test(`${who}: the token goes to the server, and nothing to the proxy`, async () => {
    for (const env of [{ HTTP_PROXY: on.proxyUrl }, { HTTP_PROXY: undefined, http_proxy: on.proxyUrl }, { http_proxy: undefined, ALL_PROXY: on.proxyUrl, all_proxy: on.proxyUrl }]) {
      on.env({ NO_PROXY: undefined, no_proxy: undefined, ...env });
      await send(on.base).catch(() => {});
      expect([Object.keys(env).at(-1), on.seen.proxy]).toEqual([Object.keys(env).at(-1), []]);
      expect(on.seen.arra.splice(0).map(({ headers }) => headers.authorization)).toEqual([`Bearer ${MASTER}`]);
    }
  });
}

test('a proxy bun cannot use at all, and lists that do not name this machine', async () => {
  on.env({ HTTP_PROXY: 'ftp://127.0.0.1:2', NO_PROXY: 'corp.example', no_proxy: 'other.example' });
  await SENDERS['arra-cli'](on.base);
  expect(on.seen.arra).toHaveLength(1);
});

test('by the name localhost', async () => {
  on.env({ HTTP_PROXY: on.proxyUrl, NO_PROXY: '127.0.0.1' });
  await SENDERS['stdio proxy, a tool'](`http://localhost:${on.port}`);
  expect([on.seen.proxy.length, on.seen.arra.length]).toEqual([0, 1]);
});

test('a server on another machine is still asked the way the owner set up', async () => {
  on.env({ HTTP_PROXY: on.proxyUrl, ORACLE_API: 'http://arra.example', ARRA_API_TOKEN: 'made-up-api-token' });
  await SENDERS['maw plugin arra, a request']('');
  expect(on.seen.proxy.map(({ url }) => url)).toEqual(['http://arra.example/api/x']);
});
