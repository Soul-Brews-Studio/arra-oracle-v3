// A paired oracle on /mcp (docs/memory-federation/SPEC.md, gates 1, 3, 4): its own token, only interface tools,
// a search narrowed to shared tiers, every call audited; unknown, expired and revoked tokens are refused.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { registerPeerToken, resetPeerTokens, revokePeer, peerForToken } from '@/mcp/peer-tokens.ts';
import { NOTHING_SHARED, peerArgs, peerOf } from '@/mcp/peer-policy.ts';
import { mcpToolByName } from '@/tools/mcp-manifest.ts';
import { mcpApp, openSession, listNames, callTool, proxyEnv, initStatus } from '@tests/mcp/support/mcp-http.ts';

const NEO = 'n'.repeat(40);
let restore: () => void;
beforeEach(() => { restore = proxyEnv(); resetPeerTokens(); });
afterEach(() => { restore(); resetPeerTokens(); });

test('a registered peer token opens /mcp and lists only tools that implement an interface', async () => {
  registerPeerToken('neo', NEO, Date.now() + 60_000);
  const app = mcpApp();
  const session = await openSession(app, NEO);
  const names = await listNames(app, session, NEO);
  // Core offers exactly these two; an installed plugin may add its own interface tools (signal: oracle_chat_receive).
  expect(names).toEqual(expect.arrayContaining(['oracle_search', 'oracle_tiers']));
  for (const hidden of ['oracle_stats', 'oracle_learn', 'oracle_read']) expect(names).not.toContain(hidden);
  const refused = await callTool(app, session, 'oracle_stats', {}, NEO);
  expect(refused.isError).toBe(true);
  expect(refused.text).toContain('not offered to paired oracles');
});

test('the server token still sees everything', async () => {
  const app = mcpApp();
  const session = await openSession(app);
  expect((await listNames(app, session)).length).toBeGreaterThan(20);
});

test('unknown, expired and revoked tokens are refused at the door (401)', async () => {
  const app = mcpApp();
  expect(await initStatus(app, NEO)).toBe(401);
  registerPeerToken('neo', NEO, Date.now() - 1);
  expect(await initStatus(app, NEO)).toBe(401);
  expect(peerForToken(NEO)).toBeNull();
  registerPeerToken('neo', NEO, null);
  expect(await initStatus(app, NEO)).toBe(200);
  expect(revokePeer('neo')).toBe(true);
  expect(await initStatus(app, NEO)).toBe(401);
});

test('a peer\'s search is narrowed to shared tiers; the server\'s own call is not touched', () => {
  const search = mcpToolByName.get('oracle_search')!;
  const peer = { authInfo: { clientId: 'peer:neo' } };
  expect(peerOf(peer)).toBe('neo');
  expect(peerArgs(peer, search, { query: 'pkill', tier: 'learning' }, ['shared'])).toEqual({ query: 'pkill', tier: ['shared'] });
  // nothing marked shared: a key no tier has, so the search finds nothing (an empty tier list would mean every tier)
  expect(peerArgs(peer, search, { query: 'pkill' }, [])).toEqual({ query: 'pkill', tier: [NOTHING_SHARED] });
  expect(peerArgs({ authInfo: { clientId: 'arra-oracle-mcp-http' } }, search, { query: 'pkill' })).toEqual({ query: 'pkill' });
});

test('peer names and tokens are checked', () => {
  expect(() => registerPeerToken('Neo Oracle', NEO, null)).toThrow('peer name');
  expect(() => registerPeerToken('neo', 'short', null)).toThrow('too short');
});
