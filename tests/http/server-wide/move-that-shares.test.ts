// POST /api/tiers/move into a tier that paired oracles read asks for the owner when the note was not shared with them; every other move does not.
import { beforeEach, expect, test } from 'bun:test';
import { withCaller } from '@/mcp/caller.ts';
import { handleTierMove } from '@/tools/tiers.ts';
import { MASTER, bearer, serverWide } from './kit.ts';

const { send, sqlite } = await serverWide({ ORACLE_MCP_HTTP_TOKEN: MASTER });
const FILE = 'ψ/memory/learnings/zz.md', member = { authInfo: { clientId: 'member:ann', extra: { tenant: 'acme', scope: 'write' } } };
const tier = () => (sqlite.query('SELECT tier FROM oracle_documents WHERE source_file = ?').get(FILE) as { tier: string }).tier;
const share = async (key: string, shared: unknown) => expect((await send('PATCH', `tiers/${key}`, bearer(MASTER), { shared })).status).toBe(200);
const move = (to: string, headers = {}) => send('POST', 'tiers/move', headers, { source_file: FILE, tier: to });
beforeEach(async () => {
  expect((await send('PUT', 'tiers', bearer(MASTER), { human_move: true })).status).toBe(200);
  for (const key of ['learning', 'memory', 'retro']) await share(key, false);
  sqlite.query("UPDATE oracle_documents SET tier = 'learning' WHERE source_file = ?").run(FILE);
});

test('into a shared tier: the owner only, and the note stays where it was', async () => {
  await share('memory', true);
  const refused = await move('memory');
  expect([refused.status, tier()]).toEqual([401, 'learning']);
  expect(refused.text).toContain('master token');
  expect([(await move('memory', bearer(MASTER))).status, tier()]).toEqual([200, 'memory']);
});

test('from one shared tier to another with the same readers, and out of it: open', async () => {
  await share('learning', true); await share('memory', ['white']);
  expect([(await move('memory')).status, tier()]).toEqual([200, 'memory']);
  expect([(await move('retro')).status, tier()]).toEqual([200, 'retro']);
});

test('a reader more than before: the owner', async () => {
  await share('learning', ['white']); await share('memory', ['white', 'black']);
  expect([(await move('memory')).status, tier()]).toEqual([401, 'learning']);
});

test('a shared tier that is switched off is read by nobody: out of it into one that is on takes the owner, and so does into it, for the day it is switched on', async () => {
  await share('memory', true); await share('retro', true);
  const on = async (enabled: boolean) => expect((await send('PATCH', 'tiers/memory', bearer(MASTER), { enabled })).status).toBe(200);
  await on(false);
  expect([(await move('memory')).status, tier()]).toEqual([401, 'learning']);
  sqlite.query("UPDATE oracle_documents SET tier = 'memory' WHERE source_file = ?").run(FILE);
  expect([(await move('retro')).status, tier()]).toEqual([401, 'memory']);
  await on(true);
  expect([(await move('retro')).status, tier()]).toEqual([200, 'retro']);
});

test('not shared: open, as every other move', async () => {
  expect([(await move('memory')).status, tier()]).toEqual([200, 'memory']);
});

test('over /mcp: a member does not share a note, the owner does', async () => {
  await share('memory', true);
  const call = (extra: Parameters<typeof withCaller>[0]) => withCaller(extra, () => handleTierMove({ source_file: FILE, tier: 'memory' }));
  const refused = await call(member);
  expect([refused.isError, refused.content[0]!.text.includes('master token'), tier()]).toEqual([true, true, 'learning']);
  const inside = await withCaller(member, () => send('PUT', 'learn/zz-note', bearer(MASTER), { tier: 'memory' })); // a request that the member's tool call sends on with the server's own token
  expect([inside.status, tier()]).toEqual([403, 'learning']);
  expect([(await call({ authInfo: { clientId: 'arra-oracle-mcp-http' } })).isError ?? false, tier()]).toEqual([false, 'memory']);
});
