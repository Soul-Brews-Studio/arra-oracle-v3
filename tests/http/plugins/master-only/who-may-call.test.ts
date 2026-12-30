// A plugin route that reads session transcripts or runs something on the machine takes the master token; admin-login.test.ts has the owner who comes by login.
import { afterEach, expect, test } from 'bun:test';
import { registerPeerToken, resetPeerTokens } from '@/mcp/peer-tokens.ts';
import { isMasterOnly } from '@/plugins/master-only.ts';
import { mintFor, resetConnectTables } from '@tests/connect/kit';
import { MASTER, CLOSED, OPEN, bearer, masterKit } from './kit.ts';

let kit: Awaited<ReturnType<typeof masterKit>>;
afterEach(() => kit.close());

test('no master token on the server: closed for everyone, also the person on this machine', async () => {
  kit = await masterKit();
  for (const [method, path] of CLOSED) {
    expect([method, path, (await kit.ask(method, path)).status]).toEqual([method, path, 401]);
    expect([method, path, (await kit.ask(method, path, { headers: bearer('a-guess') })).status]).toEqual([method, path, 403]);
  }
  expect(kit.ran()).toBe(0);
});

const SERVERS: Record<string, Record<string, string>> = {
  'ORACLE_MCP_HTTP_TOKEN': { ORACLE_MCP_HTTP_TOKEN: MASTER },
  'ARRA_API_TOKEN': { ARRA_API_TOKEN: MASTER },
  'ARRA_API_KEY': { ARRA_API_KEY: MASTER },
  'ORACLE_MCP_HTTP_TOKEN and a private space': { ORACLE_MCP_HTTP_TOKEN: MASTER, ORACLE_PRIVATE_SPACES: 'vault-a', ORACLE_TENANT_TOKENS: 'vault-a=made-up-space-token' },
};
for (const [name, env] of Object.entries(SERVERS)) {
  test(`${name}: refused without it, open with it`, async () => {
    kit = await masterKit(env);
    for (const [method, path] of CLOSED) {
      expect([method, path, (await kit.ask(method, path)).status]).toEqual([method, path, 401]);
      const other = await kit.ask(method, path, { headers: { 'x-oracle-tenant-token': 'made-up-space-token', 'tailscale-user-login': 'someone@example.com' } });
      expect([method, path, other.status]).toEqual([method, path, 'ORACLE_MCP_HTTP_TOKEN' in env ? 403 : 401]); // a space's key is somebody, not the owner
    }
    expect(kit.ran()).toBe(0);
    for (const [method, path] of CLOSED) {
      const status = (await kit.ask(method, path, { headers: bearer(MASTER) })).status;
      expect([method, path, status === 401 || status === 403]).toEqual([method, path, false]);
    }
    expect(kit.ran()).toBe(5); // the five with a handler: POST and GET oracle-dig, /api/elsewhere, /api/lens, /api/zz-run/now
  });
}

test('a member and a paired oracle are refused', async () => {
  kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER });
  const peer = 'p'.repeat(40);
  registerPeerToken('neo', peer, null);
  try {
    for (const token of [await mintFor('ann@acme.test'), peer]) {
      for (const [method, path] of CLOSED) expect([method, path, (await kit.ask(method, path, { headers: bearer(token) })).status]).toEqual([method, path, 403]);
    }
  } finally { resetPeerTokens(); resetConnectTables(); }
  expect(kit.ran()).toBe(0);
});

test('a manifest mark closes every method, and no manifest opens a listed route', () => {
  expect(isMasterOnly('oracle-dig', 'GET', '/api/plugins/oracle-dig', true)).toBe(true);
  expect(isMasterOnly('zz-fork', 'POST', '/API/plugins/oracle-dig', false)).toBe(true);
  for (const plugin of ['oracle-dig', 'zz-fork']) expect(isMasterOnly(plugin, 'GET', '/api/plugins/oracle-dig')).toBe(true);
  expect(isMasterOnly('zz-fork', 'GET', '/api/lens*')).toBe(true);
  expect(isMasterOnly('zz-fork', 'GET', '/api/lenses')).toBe(false);
});

test('the routes beside them that read no transcript and run nothing stay as they were', async () => {
  kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER });
  for (const [method, path] of OPEN) expect([method, path, (await kit.ask(method, path)).status]).toEqual([method, path, 200]);
});
