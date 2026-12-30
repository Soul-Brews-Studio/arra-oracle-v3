// A new note: its type's own tier is open to every writer, shared or not. A tier the caller names, by whatever the resolver reads, is the owner's when paired
// oracles read it. REST and /mcp, through the whole server; what is refused leaves no row and no file.
import { beforeEach, expect, test } from 'bun:test';
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { HOST, MASTER, OWN_PAGE, bearer, login, type Headers_ } from './kit.ts';
import { mount } from '@tests/http/admin-surface/mounted.ts';

const root = tempDir('zz-new-note-');
const { serve } = await mount({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_REPO_ROOT: root });
const { sqlite } = await import('@/db/index.ts');
const { mintMemberToken } = await import('@/connect/store.ts');
const member = mintMemberToken({ login: 'ann@acme.test', displayName: 'Ann', tenantId: 'default', scope: 'write', createdBy: 'zz' }).token;
const boss = login('boss@acme.test'), AGENT = { 'x-arra-client': 'mcp' };
const NOT: Array<[string, Headers_]> = [['nobody', AGENT], ['a member', bearer(member)], ['an admin login, plain', boss]];
const OWNERS: Array<[string, Headers_]> = [['the master token', { ...bearer(MASTER), ...AGENT }], ['an admin login from Studio', { ...boss, ...OWN_PAGE, ...AGENT }]];
const post = async (path: string, headers: Headers_, body: unknown, method = 'POST') => {
  const res = await serve(new Request(`http://${HOST}/${path}`, { method, headers: { 'x-arra-peer-ip': '127.0.0.1', host: HOST, 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify(body) }));
  return { status: res.status, text: await res.text(), session: res.headers.get('mcp-session-id') };
};
const api = (path: string, headers: Headers_, body: unknown, method?: string) => post(`api/v1/${path}`, headers, body, method);
const rpc = (token: string, method: string, params: object, more: Headers_ = {}) => post('mcp', { ...bearer(token), ...more }, { jsonrpc: '2.0', id: 1, method, params });
const sessions = new Map<string, string>();
/** `ok`, or what the tool says, in this token's own session. */
const call = async (token: string, name: string, args: object) => {
  if (!sessions.has(token)) sessions.set(token, (await rpc(token, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'zz', version: '0' } })).session!);
  const { status, text } = await rpc(token, 'tools/call', { name, arguments: args }, { 'mcp-session-id': sessions.get(token)! });
  const { result } = JSON.parse(text.match(/^data: (.*)$/m)?.[1] ?? text);
  return status !== 200 || result?.isError || !result ? String(result?.content?.[0]?.text ?? text) : 'ok';
};
const notes = () => (readdirSync(root, { recursive: true }) as string[]).filter((f) => statSync(join(root, f)).isFile());
const all = () => JSON.stringify([sqlite.query('SELECT id, tier FROM oracle_documents ORDER BY id').all(), notes().sort()]);
const share = async (key: string, shared: unknown) => expect((await api(`tiers/${key}`, bearer(MASTER), { shared }, 'PATCH')).status).toBe(200);
beforeEach(async () => { for (const key of ['learning', 'memory', 'resonance', 'principle']) await share(key, false); await share('retro', true); });
let n = 0;
const text = () => `zz made-up note ${++n}`;
const LINE = (tier: string) => `---\ntier: ${tier}\n---\n\n${text()}`;

mkdirSync(join(root, 'ψ/memory/zz'), { recursive: true });
writeFileSync(join(root, 'ψ/memory/zz/named.md'), '---\ntier: retro\n---\n\nzz\n');
const REST: Array<[string, () => [string, object]]> = [
  ['the body\'s tier', () => ['learn', { pattern: text(), tier: 'retro' }]],
  ['a `tier:` line in a handoff', () => ['handoff', { content: LINE('retro') }]],
  ['a file that says it', () => ['doc', { id: `zz-doc-${++n}`, type: 'learning', content: text(), source_file: 'ψ/memory/zz/named.md' }]],
];
for (const [what, make] of REST) test(`REST, named by ${what}: the owner only`, async () => {
  for (const [who, headers] of NOT) {
    const before = all(), got = await api(...((([path, body]) => [path, headers, body]) as (x: [string, object]) => [string, Headers_, object])(make()));
    expect([who, [401, 403].includes(got.status), got.text.includes('paired oracles read'), all() === before]).toEqual([who, true, true, true]);
  }
  for (const [who, headers] of OWNERS) { const [path, body] = make(); expect([who, [200, 201].includes((await api(path, headers, body)).status)]).toEqual([who, true]); }
});

test('REST, named by a folder that a rule files there', async () => {
  await share('resonance', ['white']);
  const file = () => ({ pattern: text(), sourceFile: `ψ/memory/resonance/zz-${++n}.md` });
  for (const [who, headers] of NOT) { const before = all(); expect([who, [401, 403].includes((await api('learn', headers, file())).status), all() === before]).toEqual([who, true, true]); }
  for (const [who, headers] of OWNERS) expect([who, (await api('learn', headers, file())).status]).toEqual([who, 200]);
  await share('resonance', false);
  expect((await api('learn', {}, file())).status).toBe(200);
});

test("REST and /mcp, a tier's own tool: it names its tier", async () => {
  await share('memory', true);
  for (const [who, headers] of NOT) { const before = all(); expect([who, [401, 403].includes((await api('tiers/tool/remember', headers, { text: text(), said_by: 'zz' })).status), all() === before]).toEqual([who, true, true]); }
  for (const [who, headers] of OWNERS) expect([who, (await api('tiers/tool/remember', headers, { text: text(), said_by: 'zz' })).status]).toEqual([who, 200]);
  const before = all();
  expect([await call(member, 'oracle_remember', { text: text(), said_by: 'zz' }), all() === before]).toEqual([expect.stringContaining('paired oracles read'), true]);
  expect(await call(MASTER, 'oracle_remember', { text: text(), said_by: 'zz' })).toBe('ok');
  await share('memory', false);
  expect((await api('tiers/tool/remember', AGENT, { text: text(), said_by: 'zz' })).status).toBe(200);
});

test('/mcp, the argument of oracle_learn, a field of a type with that name, a line in a handoff: the owner only', async () => {
  expect((await api('content-types/zz-tiered', bearer(MASTER), { label: { en: 'ZZ' }, fields: { tier: { kind: 'text' } } }, 'PUT')).status).toBe(200);
  for (const [name, make] of [['oracle_learn', () => ({ pattern: text(), tier: 'retro' })], ['oracle_learn', () => ({ pattern: text(), type: 'zz-tiered', fields: { tier: 'retro' } })], ['oracle_handoff', () => ({ content: LINE('retro'), slug: `zz-${++n}` })]] as const) {
    const before = all();
    expect([name, await call(member, name, make()), all() === before]).toEqual([name, expect.stringContaining('paired oracles read'), true]);
    expect([name, await call(MASTER, name, make())]).toEqual([name, 'ok']);
  }
});

test("the type's own tier, shared: open to everybody, named by hand or not; so is a tier nobody reads", async () => {
  await share('learning', true); await share('resonance', true);
  for (const [who, headers] of [...NOT, ...OWNERS]) for (const body of [{ pattern: text() }, { pattern: text(), tier: 'learning' }, { pattern: text(), tier: 'memory' }]) {
    expect([who, body, (await api('learn', { ...headers, ...AGENT }, body)).status]).toEqual([who, body, 200]);
  }
  const decision = { type: 'decision', fields: { decided_by: 'zz', status: 'accepted' } };
  for (const args of [decision, { ...decision, tier: 'resonance' }, { tier: 'learning' }]) for (const token of [member, MASTER]) expect([args, await call(token, 'oracle_learn', { pattern: text(), ...args })]).toEqual([args, 'ok']);
  expect(await call(member, 'oracle_learn', { pattern: text(), tier: 'resonance' })).toContain('paired oracles read');
  expect((await api('handoff', {}, { content: text() })).status).toBe(201);
});

test('a `tier:` line in the text of a learning is text: it names no tier', async () => {
  expect((await api('learn', {}, { pattern: LINE('retro') })).status).toBe(200);
  expect(JSON.parse((await api('tiers/resolve', {}, { dry_run: true })).text).moves.filter((m: { to: string }) => m.to === 'retro')).toEqual([]);
});
