// HTTP MCP (/mcp, #3432): a write member saves in their own space and signs it; a read member and a peer cannot.
import { afterAll, expect, test } from 'bun:test';
import { noteFiles, restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';
import { registerPeerToken, resetPeerTokens } from '@/mcp/peer-tokens.ts';
import { callTool, listNames, mcpApp, openSession } from '@tests/mcp/support/mcp-http.ts';
import { asMaster, call, connect, mintFor, resetConnectTables } from '@tests/connect/kit';

const PEER = 'n'.repeat(40);
resetConnectTables();
afterAll(() => { resetPeerTokens(); resetConnectTables(); restoreEnv(); });
const note = { text: 'the glider likes blossom', said_by: 'ann' };

test('read member and paired peer: not listed, refused; write member: saved on tier memory, and cannot make tools', async () => {
  const app = mcpApp();
  registerPeerToken('neo', PEER, Date.now() + 60_000);
  const member = await mintFor('ann@acme.test');
  for (const [token, why] of [[member, 'read-only'], [PEER, 'not offered to paired oracles']]) {
    const session = await openSession(app, token);
    expect(await listNames(app, session, token)).not.toContain('oracle_remember');
    const refused = await callTool(app, session, 'oracle_remember', note, token);
    expect([refused.isError, refused.text]).toEqual([true, expect.stringContaining(why)]);
  }

  const listed = (await call(connect(), 'GET', '/api/connect/members', { headers: asMaster() })).body.members[0];
  await call(connect(), 'POST', `/api/connect/members/${listed.id}/scope`, { headers: asMaster(), body: { scope: 'write' } });
  const session = await openSession(app, member);
  expect(await listNames(app, session, member)).toContain('oracle_remember');
  const nameless = await callTool(app, session, 'oracle_remember', { text: note.text }, member);
  expect([nameless.isError, nameless.text]).toEqual([true, expect.stringContaining('said_by')]);
  expect(noteFiles()).toEqual([]);
  const made = await callTool(app, session, 'oracle_tier_set', { key: 'retro', tool: { verb: 'decide', description: 'x' } }, member);
  expect([made.isError, made.text]).toEqual([true, expect.stringContaining('needs the master token')]);
  const ran = await callTool(app, session, 'oracle_remember', { ...note, tier: 'resonance', tenantId: 'other' }, member);
  expect(ran.isError).toBeUndefined();
  const saved = row(JSON.parse(ran.text).id);
  expect([saved.tier, saved.tenant_id, saved.said_by]).toEqual(['memory', listed.tenant ?? 'default', 'ann']);
  expect(saved.created_by).toContain('member:ann@acme.test');
});
