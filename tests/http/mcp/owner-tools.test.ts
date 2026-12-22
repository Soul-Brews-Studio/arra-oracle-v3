// A plugin tool that does what a closed route does is the owner's: a member (also with a write token) and a paired oracle neither see nor run it.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { registerPeerToken, resetPeerTokens } from '@/mcp/peer-tokens.ts';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { mcpApp, openSession, listNames, callTool, proxyEnv, TOKEN } from '@tests/mcp/support/mcp-http.ts';
import { pluginFixture } from '@tests/mcp/support/remote-plugins.ts';
import { asMaster, call, connect, mintFor, resetConnectTables } from '@tests/connect/kit';
import { consoleOf } from '@tests/_support/console-capture.ts';

const PEER = 'p'.repeat(40);
let restore: () => void;
beforeEach(() => { restore = proxyEnv(); resetConnectTables(); resetPeerTokens(); });
afterEach(() => { restore(); resetPeerTokens(); });

const given = { readOnly: true, implements: ['arra.chat/1'] }; // everything a member and a peer may otherwise call
const CLOSED = ['zz_marked', 'zz_same_handler', 'oracle_skills', 'oracle_pair', 'oracle_signal_status', 'oracle_peer_tools', 'oracle_fed_call', 'oracle_chat_send', 'oracle_sessions', 'oracle_session_get'];
const load = () => pluginFixture('zz-owner', [...CLOSED.map((name) => ({ name, ...given, ...(name === 'zz_marked' && { masterOnly: true }), ...(name === 'zz_same_handler' && { handler: 'slow' }) })), { name: 'zz_open', ...given }, { name: 'oracle_dig', ...given }],
  { apiRoutes: [{ path: '/api/zz-owner/run', methods: ['POST'], handler: 'slow', masterOnly: true }] });

async function writeMember(): Promise<string> {
  const token = await mintFor('ann@acme.test');
  const id = (await call(connect(), 'GET', '/api/connect/members', { headers: asMaster() })).body.members[0].id;
  await call(connect(), 'POST', `/api/connect/members/${id}/scope`, { headers: asMaster(), body: { scope: 'write' } });
  return token;
}
const guests: Record<string, () => Promise<string>> = {
  'a member who reads': () => mintFor('ann@acme.test'),
  'a member who writes': writeMember,
  'a paired oracle': async () => { registerPeerToken('neo', PEER, Date.now() + 60_000); return PEER; },
};
for (const [who, tokenOf] of Object.entries(guests)) {
  test(`${who} does not see them, is told why, and leaves a line`, async () => {
    const fixture = load();
    try {
      const token = await tokenOf();
      const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(await fixture.load()) });
      const session = await openSession(app, token);
      const names = await listNames(app, session, token);
      expect(names).toContain('zz_open');
      expect(names.filter((name) => CLOSED.includes(name))).toEqual([]);
      for (const name of CLOSED) {
        let refused = { text: '' } as Awaited<ReturnType<typeof callTool>>;
        const said = await consoleOf(async () => { refused = await callTool(app, session, name, {}, token); });
        expect([name, refused.isError, refused.text]).toEqual([name, true, expect.stringMatching(/owner of this Oracle/)]);
        expect(said).toMatch(new RegExp(`^MCP zz-owner:${name} 403 `, 'm'));
      }
      expect((await callTool(app, session, 'oracle_dig', { sessions: {} }, token)).text).toContain('without sessions');
      for (const trace of [{ query: 'a' }, 'a', null]) expect((await callTool(app, session, 'oracle_dig', { subject: 'x', trace }, token)).text).toContain('without trace');
      expect((await callTool(app, session, 'oracle_dig', { subject: 'x', trace: false }, token)).isError).toBeUndefined();
      expect((await callTool(app, session, 'oracle_dig', {}, token)).isError).toBeUndefined();
    } finally { fixture.cleanup(); }
  });
}

test('the master token sees and runs all of them', async () => {
  const fixture = load();
  try {
    const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(await fixture.load()) });
    const session = await openSession(app, TOKEN);
    expect(await listNames(app, session)).toEqual(expect.arrayContaining(CLOSED));
    for (const name of [...CLOSED, 'oracle_dig']) expect([name, (await callTool(app, session, name, { sessions: {}, trace: { query: 'a' } })).isError]).toEqual([name, undefined]);
  } finally { fixture.cleanup(); }
});
