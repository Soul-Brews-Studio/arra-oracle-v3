// What a plugin's process learns about the caller: no credential of this arra, no login header, no session cookie; and it starts without arra's tokens.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { pluginProcessEnv, upstreamHeaders } from '@/plugins/upstream.ts';
import { upstreamKit, type Said } from './kit.ts';

let kit: Awaited<ReturnType<typeof upstreamKit>>;
beforeAll(async () => { kit = await upstreamKit(); });
afterAll(() => kit.close());

const SENT = { 'tailscale-user-login': 'ann@acme.test', 'tailscale-user-name': 'Ann', 'x-arra-peer-ip': '127.0.0.1', cookie: 'oracle_session=zz-session', 'x-oracle-tenant-token': 'zz-space-token' };
for (const path of ['/api/plugins/zz-up/server/x', '/api/zz-up/via/x']) {
  test(`${path}: the caller's login and arra's tokens stay here, the rest goes on`, async () => {
    for (const token of ['zz-master', 'zz-space-token']) {
      const said = await (await kit.ask(path, { ...SENT, authorization: `Bearer ${token}`, 'x-forwarded-for': '100.64.0.9', 'x-zz-own': 'yes' })).json() as Said;
      for (const name of [...Object.keys(SENT), 'authorization']) expect([name, said.headers[name]]).toEqual([name, undefined]);
      expect([said.headers['x-zz-own'], said.headers['x-forwarded-for']]).toEqual(['yes', '100.64.0.9']);
      expect(JSON.stringify(said)).not.toContain(token);
    }
  });
}

test('a key of the service behind the proxy goes through', async () => {
  const said = await (await kit.ask('/api/zz-up/via/x', { authorization: 'Bearer its-own-key', 'x-api-key': 'its-own-key' })).json() as Said;
  expect([said.headers.authorization, said.headers['x-api-key']]).toEqual(['Bearer its-own-key', 'its-own-key']);
});

test('the process starts without the tokens of this arra', async () => {
  expect((await (await kit.ask('/api/plugins/zz-up/server/x')).json() as Said).env).toEqual([]);
});

test('the plugin whose server is an arra of its own keeps them: without them it would stand open', () => {
  const env = { ARRA_API_TOKEN: 'zz-api', PATH: '/bin' };
  expect(pluginProcessEnv('arra', env)).toEqual(env);
  expect(pluginProcessEnv('zz-up', env)).toEqual({ PATH: '/bin' });
  const asked = new Request('http://localhost/', { headers: { authorization: 'Bearer zz-api', 'tailscale-user-login': 'ann@acme.test' } });
  expect([...upstreamHeaders(asked, 'arra', env).keys()]).toEqual(['authorization']);
  expect([...upstreamHeaders(asked, 'zz-up', env).keys()]).toEqual([]);
});
