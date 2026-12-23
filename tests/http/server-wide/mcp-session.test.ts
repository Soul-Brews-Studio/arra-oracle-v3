// An /mcp session is a number, not a credential: every call in it is judged by the token that call carries, as that token stands now. The whole server
// as it is mounted; members made through Connect.
import { afterEach, expect, test } from 'bun:test';
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { HOST, MASTER, OWN_PAGE, bearer, login } from './kit.ts';
import { mount } from '@tests/http/admin-surface/mounted.ts';

const { serve, ask } = await mount({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_REPO_ROOT: join(tempDir('zz-mcp-session-'), 'repo') });
afterEach(() => { delete process.env.ORACLE_PRIVATE_SPACES; delete process.env.ARRA_RUNS_TAKE_TOKEN; });
const { sqlite } = await import('@/db/index.ts');
sqlite.prepare("INSERT INTO tenants (id, name, created_at, updated_at) VALUES ('acme', 'acme', 1, 1)").run();
const api = async (method: string, path: string, headers: Record<string, string>, body?: unknown) => {
  const res = await serve(new Request(`http://${HOST}/api/v1/${path}`, { method, headers: { 'x-arra-peer-ip': '127.0.0.1', host: HOST, 'content-type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
  return { status: res.status, body: await res.json() as any };
};
const mcp = async (token: string, session: string | null, method: string, params: object = {}, more: Record<string, string> = {}) => {
  const res = await serve(new Request(`http://${HOST}/mcp`, { method: 'POST', headers: { 'x-arra-peer-ip': '127.0.0.1', host: HOST, 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...bearer(token), ...(session ? { 'mcp-session-id': session } : {}), ...more }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }));
  const text = await res.text(), data = text.match(/^data: (.*)$/m)?.[1] ?? text;
  return { status: res.status, session: res.headers.get('mcp-session-id'), answer: JSON.parse(data || '{}') };
};
const open = async (token: string) => (await mcp(token, null, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'zz', version: '0' } })).session!;
/** `ok`, or what the refusal says. */
const call = async (token: string, session: string, name: string, args: object = {}, more = {}): Promise<string> => {
  const { status, answer } = await mcp(token, session, 'tools/call', { name, arguments: args }, more);
  return status !== 200 ? `HTTP ${status}` : answer.result?.isError ? answer.result.content[0].text : answer.result ? 'ok' : JSON.stringify(answer);
};
const invited = async (scope: 'read' | 'write', by: Record<string, string> = bearer(MASTER)) => {
  const invite = await api('POST', 'connect/invites', { ...by, 'x-oracle-tenant': 'acme' }, { scope });
  expect([invite.status, invite.body.scope]).toEqual([200, scope]);
  return (await api('POST', 'connect/token', {}, { invite: invite.body.code, name: 'Zz' })).body as { token: string; id: string };
};
const NOTE = { pattern: 'zz made-up note', concepts: ['zz'] };

test('a member writes, is set to read, and the same session writes no more; removed, it is nobody', async () => {
  const { token, id } = await invited('write'), session = await open(token);
  expect(await call(token, session, 'oracle_learn', NOTE)).toBe('ok');
  expect((await api('POST', `connect/members/${id}/scope`, { ...bearer(MASTER), 'x-oracle-tenant': 'acme' }, { scope: 'read' })).status).toBe(200);
  expect(await call(token, session, 'oracle_learn', { pattern: 'zz second', concepts: ['zz'] })).toContain('read-only');
  expect(await call(token, session, 'oracle_tiers')).toBe('ok');
  expect((await api('POST', `connect/members/${id}/revoke`, { ...bearer(MASTER), 'x-oracle-tenant': 'acme' })).status).toBe(200);
  expect(await call(token, session, 'oracle_tiers')).toBe('HTTP 401');
});

test('the space becomes private: the open session reads and writes nothing in it', async () => {
  const { token } = await invited('write'), session = await open(token);
  expect(await call(token, session, 'oracle_list')).toBe('ok');
  process.env.ORACLE_PRIVATE_SPACES = 'acme';
  for (const [name, args] of [['oracle_list', {}], ['oracle_learn', { pattern: 'zz third', concepts: ['zz'] }]] as const) expect(await call(token, session, name, args)).toMatch(/private/i);
});

test("the owner's session with a member's token is a member's, and the other way round", async () => {
  const { token } = await invited('write'), owners = await open(MASTER), members = await open(token);
  expect(await call(token, owners, 'oracle_menu_set', { layout: 'header' })).toContain('master token');
  expect(await call(token, owners, 'oracle_hub', { action: 'invite' })).toContain('needs the owner');
  expect(await call(MASTER, members, 'oracle_menu_set', { layout: 'header' })).toBe('ok');
  expect(await call('made-up-guess', owners, 'oracle_tiers')).toBe('HTTP 401');
});

test("the switch set: an admin's login makes an invite, a token from it runs nothing, sends nothing and sets no address", async () => {
  process.env.ARRA_RUNS_TAKE_TOKEN = '1';
  const boss = { ...login('boss@acme.test'), ...OWN_PAGE };
  const { token } = await invited('write', boss), session = await open(token);
  for (const [name, args] of [['oracle_vault', { action: 'sync' }], ['oracle_vault', { action: 'share', text: 'zz' }], ['oracle_hub', { action: 'join', url: 'http://zz.example.test', code: 'zz' }], ['oracle_hub', { action: 'discover' }], ['oracle_hub', { action: 'hubs' }],
    ['oracle_plugin_install', { name: 'zz' }], ['oracle_plugin_index', { action: 'add', name: 'zz', url: 'https://example.invalid/i.json' }], ['oracle_vector_set', { embedderName: 'zz', embedderEndpoint: 'http://zz.example.test' }]] as const) {
    for (const more of [{}, boss]) expect([name, args, more, await call(token, session, name, args, more)]).toEqual([name, args, more, expect.stringMatching(/needs the owner|master token|Unknown tool/)]);
  }
  expect((await ask('GET', '/api/v1/arra/hubs', HOST, bearer(MASTER))).status).toBe(200);
});

test('the master token with the value of a space\'s own token or key opens no session, and with a value of its own it does', async () => {
  const enter = (token = MASTER) => mcp(token, null, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'zz', version: '0' } });
  const hello = async () => (await enter()).status, says = async (token?: string) => JSON.stringify((await enter(token)).answer).includes('a value of its own');
  for (const [name, value] of [['ORACLE_TENANT_TOKENS', `{"acme":"${MASTER}"}`], ['ORACLE_TENANT_API_KEYS', `{"acme":"${MASTER}"}`]] as const) {
    process.env[name] = value;
    try { expect([name, await hello(), await says(), await says('made-up-guess')]).toEqual([name, 401, true, false]); } finally { delete process.env[name]; }
  }
  expect(await hello()).toBe(200);
});
