// A note put where paired oracles read it is the owner's: an existing one by whatever moves it, a new one when the caller names the tier. Every kind of
// caller, through the whole server; what is refused leaves every field and the file as they were.
import { beforeEach, expect, test } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { MASTER, OWN_PAGE, bearer, login, serverWide, type Headers_ } from './kit.ts';

const root = tempDir('zz-note-sharing-');
const { send, sqlite } = await serverWide({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_REPO_ROOT: root });
const { mintMemberToken } = await import('@/connect/store.ts');
const { registerPeerToken } = await import('@/mcp/peer-tokens.ts');
sqlite.prepare("INSERT INTO tenants (id, name, created_at, updated_at) VALUES ('acme', 'acme', 1, 1)").run();
const member = mintMemberToken({ login: 'ann@acme.test', displayName: 'Ann', tenantId: 'default', scope: 'write', createdBy: 'zz' }).token;
const PEER = 'made-up-peer'.padEnd(40, '-');
registerPeerToken('white', PEER, null);
const boss = login('boss@acme.test');
const NOT: Array<[string, Headers_]> = [['nobody', {}], ['nobody, marked mcp', { 'x-arra-client': 'mcp' }], ['a member', bearer(member)], ['a paired oracle', bearer(PEER)], ['an admin login, plain', boss], ['a stranger', { ...login('eve@acme.test'), ...OWN_PAGE }]];
const OWNERS: Array<[string, Headers_]> = [['the master token', bearer(MASTER)], ['an admin login from Studio', { ...boss, ...OWN_PAGE }]];

const FILE = 'ψ/memory/learnings/zz.md', NEXT = 'ψ/memory/learnings/zz-next.md';
const write = (file: string, text: string) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), text); };
const files = () => (existsSync(root) ? (readdirSync(root, { recursive: true }) as string[]).filter((f) => statSync(join(root, f)).isFile()).sort().map((f) => [f, readFileSync(join(root, f), 'utf-8')]) : []);
/** Every field of every row, the text that is searched, the log of learnings, and every file. */
const all = () => JSON.stringify([sqlite.query('SELECT * FROM oracle_documents ORDER BY id').all(), sqlite.query('SELECT id, content, concepts FROM oracle_fts ORDER BY id').all(), sqlite.query('SELECT COUNT(*) n FROM learn_log').all(), files()]);
const share = async (key: string, shared: unknown) => expect((await send('PATCH', `tiers/${key}`, bearer(MASTER), { shared })).status).toBe(200);
const tierOf = (id: string) => (sqlite.query('SELECT tier FROM oracle_documents WHERE id = ?').get(id) as { tier: string } | null)?.tier;
beforeEach(async () => {
  expect((await send('PUT', 'tiers', bearer(MASTER), { human_move: true })).status).toBe(200);
  for (const key of ['learning', 'memory', 'principle']) await share(key, false);
  await share('retro', true);
  sqlite.query("DELETE FROM oracle_documents WHERE id != 'zz-note'").run();
  sqlite.query("UPDATE oracle_documents SET tier = 'learning', previous_tier = NULL, archived_at = NULL, source_file = ? WHERE id = 'zz-note'").run(FILE);
  write(FILE, '---\ntitle: zz\n---\n\nmade-up text\n');
  write(NEXT, '---\ntitle: zz next\n---\n\nother made-up text\n');
});

/** Ways that put the existing note into `retro`, which paired oracles read. */
const MOVES: Array<[string, string, string, object, (() => void)?]> = [
  ['PUT learn with a tier', 'PUT', 'learn/zz-note', { tier: 'retro', pattern: 'zz changed', concepts: ['zz-changed'], origin: 'zz' }],
  ['PUT learn with a tier and another file', 'PUT', 'learn/zz-note', { tier: 'retro', sourceFile: NEXT }],
  ['PUT learn with a file that says the tier', 'PUT', 'learn/zz-note', { sourceFile: NEXT }, () => write(NEXT, '---\ntier: retro\n---\n\nother\n')],
  ['tiers/move', 'POST', 'tiers/move', { source_file: FILE, tier: 'retro' }],
  ['a restore from the archive', 'POST', 'tiers/move', { source_file: FILE, tier: 'retro' }, () => sqlite.query("UPDATE oracle_documents SET tier = 'archive', previous_tier = 'retro', archived_at = 1 WHERE id = 'zz-note'").run()],
];
for (const [what, method, path, body, prepare] of MOVES) test(`an existing note, ${what}: the owner, and nothing changes for anybody else`, async () => {
  prepare?.();
  const before = all();
  for (const [who, headers] of NOT) {
    const got = await send(method, path, headers, body);
    expect([who, [401, 403].includes(got.status), all() === before]).toEqual([who, true, true]);
    if (who !== 'a paired oracle') expect([who, got.text]).toEqual([who, expect.stringContaining('paired oracles read')]);
  }
  for (const [who, headers] of OWNERS) {
    const got = await send(method, path, headers, body);
    expect([who, got.status]).toEqual([who, 200]);
    if (path.startsWith('tiers') || 'tier' in body) expect([who, tierOf('zz-note')]).toEqual([who, 'retro']);
    sqlite.query("UPDATE oracle_documents SET tier = 'learning', source_file = ? WHERE id = 'zz-note'").run(FILE);
  }
});

test('another note on the file the learning is pointed at is not shared along with it', async () => {
  sqlite.query("UPDATE oracle_documents SET tier = 'retro' WHERE id = 'zz-note'").run();
  sqlite.prepare("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, tier) VALUES ('zz-other', 'default', 'learning', ?, '[]', 1, 1, 1, 'learning')").run(NEXT);
  const before = all();
  expect([(await send('PUT', 'learn/zz-note', {}, { sourceFile: NEXT, tier: 'retro' })).status, all() === before]).toEqual([401, true]);
});

test('an existing id or file is not written over by a new note, and a `tier:` line in the text of an existing one moves nothing', async () => {
  const LINE = '---\ntier: retro\n---\n\nzz text';
  expect((await send('POST', 'learn', bearer(MASTER), { pattern: 'zz', id: 'zz-note', tier: 'retro' })).status).toBe(409);
  expect((await send('POST', 'learn', bearer(MASTER), { pattern: 'zz', sourceFile: FILE, tier: 'retro' })).status).toBe(409);
  for (const [method, path, body, headers] of [['PUT', 'learn/zz-note', { pattern: LINE }, {}], ['PATCH', 'doc/zz-note', { content: LINE, title: 'zz' }, bearer(MASTER)]] as const) expect([path, (await send(method, path, headers, body)).status]).toEqual([path, 200]);
  expect(readFileSync(join(root, FILE), 'utf-8')).not.toContain('tier:');
  expect(JSON.parse((await send('POST', 'tiers/resolve', {}, { dry_run: true })).text).moves.filter((m: { to: string }) => m.to === 'retro')).toEqual([]);
});

test('every other edit and move of an existing note stays open', async () => {
  expect((await send('PUT', 'learn/zz-note', {}, { pattern: 'zz edited', tier: 'memory' })).status).toBe(200);
  expect(tierOf('zz-note')).toBe('memory');
  expect((await send('PUT', 'learn/zz-note', {}, { sourceFile: NEXT })).status).toBe(200);
});
