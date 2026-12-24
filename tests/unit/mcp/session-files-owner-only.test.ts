// The session transcripts of this machine are the owner's: a member and a paired oracle are told so, by tool. The plugin's route: tests/http/plugins/master-only/.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { ownerToolRefusal, ownerToolSeen } from '@/mcp/owner-tools.ts';

const NAMES = ['ORACLE_MCP_HTTP_TOKEN', 'ARRA_ADMIN_LOGINS', 'ARRA_API_KEY', 'ARRA_API_TOKEN', 'ORACLE_TENANT_TOKENS'];
const saved = NAMES.map((name) => [name, process.env[name]] as const);
beforeAll(() => { for (const name of NAMES) delete process.env[name]; process.env.ORACLE_MCP_HTTP_TOKEN = 'master-secret'; });
afterAll(() => { for (const [name, value] of saved) if (value === undefined) delete process.env[name]; else process.env[name] = value; });

const member = { authInfo: { clientId: 'member:ann', extra: { tenant: 'acme', scope: 'write' } } };
const peer = { authInfo: { clientId: 'peer:birch' } };
const tool = (name: string) => ({ name, readOnly: true, implements: ['arra.dig/1'] }) as never;

for (const name of ['oracle_sessions', 'oracle_session_list', 'oracle_session_get', 'oracle_session_search']) test(`${name} is neither listed nor run for a member or a peer; the owner keeps it`, () => {
  expect(ownerToolSeen(member, tool(name))).toBe(false);
  expect(ownerToolSeen(peer, tool(name))).toBe(false);
  expect(ownerToolRefusal(member, tool(name), {})).toContain('master token or admin only');
  expect(ownerToolRefusal(peer, tool(name), {})).toContain('master token or admin only');
  for (const owner of [undefined, { authInfo: { clientId: 'arra-oracle-mcp-http' } }]) {
    expect(ownerToolRefusal(owner, tool(name), {})).toBeUndefined();
  }
});

test('oracle_dig runs without sessions and is refused with them', () => {
  for (const args of [{ sessions: {} }, { sessions: { limit: 3 } }, { includeSessions: true }, { include_sessions: true }, { sessions: 'false' }, { sessions: null }, { sessions: 0 }, { Sessions: true }, { options: { sessions: {} } }, [{ sessions: {} }], 'sessions']) {
    expect(ownerToolRefusal(member, tool('oracle_dig'), args as never)).toContain('without sessions');
    expect(ownerToolRefusal(peer, tool('oracle_dig'), args as never)).toContain('without sessions');
  }
  for (const args of [{}, { sessions: false }, { subject: 'sessions', dug_by: 'me', evidence: [] }]) expect(ownerToolRefusal(member, tool('oracle_dig'), args)).toBeUndefined();
});
