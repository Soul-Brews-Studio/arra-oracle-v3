// A tier's tool reaches every space's agents (#3432): on a protected server only a store admin may add or change one over HTTP.
import { expect, test } from 'bun:test';
import { MASTER, SPACE_HEADERS, tierServer, tool } from '@tests/_support/tier-gate-kit.ts';
import { defaultTiers } from '@/tiers/defaults.ts';

const spaceToken = ['blue', 'space'].join('-');
const { send, saved } = await tierServer({
  ORACLE_MCP_HTTP_TOKEN: MASTER, ORACLE_TENANT_TOKENS: JSON.stringify({ blue: spaceToken }), ORACLE_PRIVATE_SPACES: 'blue', ARRA_ADMIN_LOGINS: 'boss@acme.test',
});
const whole = (verb: string) => ({ tiers: [...defaultTiers(), { key: 'evil', color: '#123456', enabled: true, search: 'normal', fade: 'never', ...tool(verb) }] });
const master = { authorization: `Bearer ${MASTER}` };

test('a space token, no credential and a non-admin login are refused and nothing is saved; the master token passes', async () => {
  for (const [status, headers] of [[403, SPACE_HEADERS(spaceToken)], [401, {}], [403, { 'tailscale-user-login': 'guest@x.test' }]] as const) {
    expect((await send('PATCH', '/api/v1/tiers/evil', headers, tool('evil'))).status).toBe(status);
    expect((await send('PUT', '/api/v1/tiers', headers, whole('evil'))).status).toBe(status);
  }
  expect((await send('PATCH', '/api/v1/tiers/memory', {}, { tool: { verb: 'remember', description: 'changed' } })).status).toBe(401);
  expect(saved()).toBeNull();
  expect((await send('PATCH', '/api/v1/tiers/evil', master, tool('evil'))).status).toBe(200);
  expect((await send('PUT', '/api/v1/tiers', master, whole('other'))).status).toBe(200);
});

test('an edit that leaves every tool as it is asks for the admin too: the Studio round trip', async () => {
  const { tiers } = (await send('GET', '/api/v1/tiers', master)).body;
  for (const [headers, status] of [[{}, 401], [master, 200]] as const) {
    expect((await send('PUT', '/api/v1/tiers', headers, { tiers })).status).toBe(status);
    expect((await send('PATCH', '/api/v1/tiers/retro', headers, { label: 'Looking back' })).status).toBe(status);
  }
});
