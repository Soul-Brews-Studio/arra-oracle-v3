// Three tokens of three values, one value in two places, and two credentials in one request: which one decides. The whole server as it is mounted.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { tokenToSend } from '@/arra/loopback-base.ts';
import { MASTER, OWN_PAGE, bearer, login, serverWide, type Headers_ } from './kit.ts';

const API = 'made-up-api', KEY = 'made-up-key', ACME = 'made-up-acme', HIDDEN = 'made-up-hidden', PEER = 'made-up-peer'.padEnd(40, '-');
const ENV = { ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: API, ARRA_API_KEY: KEY, ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_TENANT_TOKENS: JSON.stringify({ acme: ACME, hidden: HIDDEN }), ORACLE_TENANT_API_KEYS: '{"birch":"made-up-birch"}', ORACLE_PRIVATE_SPACES: 'hidden' };
const { send, state, sqlite } = await serverWide(ENV);
for (const id of ['acme', 'birch']) sqlite.prepare('INSERT INTO tenants (id, name, created_at, updated_at) VALUES (?, ?, 1, 1)').run(id, id);
const { registerPeerToken, resetPeerTokens } = await import('@/mcp/peer-tokens.ts');
const { mintMemberToken } = await import('@/connect/store.ts');
const set = (env: Record<string, string>) => { Object.assign(process.env, env); };
beforeEach(() => set(ENV));
afterEach(() => { set(ENV); resetPeerTokens(); });
const boss = { ...login('boss@acme.test'), ...OWN_PAGE };
const save = (headers: Headers_) => send('POST', 'menu/layout', headers, { layout: 'header' });
const refused = async (headers: Headers_, says?: string) => {
  const before = state(), got = await save(headers);
  expect([headers, [400, 401, 403].includes(got.status), state() === before]).toEqual([headers, true, true]);
  if (says) expect(got.text).toContain(says);
};
const space = (id: string, token?: string): Headers_ => ({ 'x-oracle-tenant': id, ...(token ? { 'x-oracle-tenant-token': token } : {}) });

test('three tokens of three values: ORACLE_MCP_HTTP_TOKEN opens every layer, the other two only their own', async () => {
  expect([(await send('GET', 'stats', bearer(MASTER))).status, (await save(bearer(MASTER))).status]).toEqual([200, 200]);
  for (const other of [API, KEY]) { expect([other, (await send('GET', 'stats', bearer(other))).status]).toEqual([other, 401]); await refused(bearer(other)); }
  for (const [headers, status] of [[space('acme'), 403], [space('acme', ACME), 200], [space('hidden', HIDDEN), 200]] as Array<[Headers_, number]>) expect([headers, (await send('GET', 'stats', { ...headers, ...bearer(MASTER) })).status === 200]).toEqual([headers, status === 200]);
  expect((await send('GET', 'stats', { ...space('hidden'), ...bearer(MASTER) })).status).toBeGreaterThanOrEqual(400);
});

test('the clients send in that order, and the blank ones not at all', () => {
  const pick = (mcp: string, api: string, key: string, loopback = true, owner = false) => tokenToSend({ ORACLE_MCP_HTTP_TOKEN: mcp, ARRA_API_TOKEN: api, ARRA_API_KEY: key }, { loopback, owner });
  expect([pick('m', 'a', 'k'), pick('m', 'a', ''), pick('m', '', 'k'), pick('m', '', ''), pick(' ', 'a', 'k'), pick(' ', ' ', ' ')]).toEqual(['m', 'a', 'k', 'm', 'a', undefined]);
  expect([pick('m', 'a', 'k', true, true), pick('m', 'a', '', true, true), pick('m', '', 'k', true, true), pick('', 'a', 'k', true, true)]).toEqual(['m', 'm', 'm', 'a']);
  expect([pick('m', 'a', 'k', false, true), pick('m', '', 'k', false, true), pick('m', '', '', false, true)]).toEqual(['a', undefined, undefined]);
});

test("one value as the master token and as a space's: it is the space's", async () => {
  set({ ARRA_API_TOKEN: '', ARRA_API_KEY: '' });
  const { token } = mintMemberToken({ login: 'ann@acme.test', displayName: 'Ann', tenantId: 'acme', scope: 'write', createdBy: 'zz' });
  registerPeerToken('white', PEER, null);
  for (const value of [ACME, HIDDEN, 'made-up-birch', token, PEER]) for (const name of ['ORACLE_MCP_HTTP_TOKEN', 'ARRA_API_KEY']) {
    set({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_KEY: '', [name]: value });
    for (const headers of [bearer(value), { ...bearer(value), ...space('acme', ACME) }]) await refused(headers);
  }
  set({ ORACLE_MCP_HTTP_TOKEN: ACME, ARRA_API_KEY: '' });
  await refused(bearer(ACME), 'a value of its own');
});

test('a token of blanks is none', async () => {
  set({ ORACLE_MCP_HTTP_TOKEN: '  ', ARRA_API_TOKEN: ' ', ARRA_API_KEY: ' ' });
  for (const headers of [bearer(' '), bearer('  '), { authorization: 'Bearer' }, {}]) await refused(headers);
});

test("a login beside a space's credential does not lift it", async () => {
  set({ ARRA_API_TOKEN: '', ARRA_API_KEY: '' });
  expect((await save(boss)).status).toBe(200);
  await send('POST', 'menu/layout', bearer(MASTER), { reset: true });
  const { token } = mintMemberToken({ login: 'ann@acme.test', displayName: 'Ann', tenantId: 'acme', scope: 'write', createdBy: 'zz' });
  registerPeerToken('white', PEER, null);
  for (const lower of [bearer(token), bearer(PEER), bearer('made-up-birch'), { 'x-api-key': 'made-up-birch' }]) {
    await refused({ ...boss, ...lower });
    expect([lower, (await send('GET', 'connect/members', { ...boss, ...lower })).status]).toEqual([lower, 403]);
    expect([lower, (await send('POST', 'indexer/start', { ...boss, ...lower }, {})).status]).toEqual([lower, 403]);
  }
});

test("the token of the space picked in Studio leaves the login as it is; as a Bearer or a key it takes the login away", async () => {
  set({ ARRA_API_TOKEN: '', ARRA_API_KEY: '' });
  for (const picked of [space('acme', ACME), space('hidden', HIDDEN), { 'x-oracle-tenant-token': HIDDEN }, bearer('made-up-unknown')]) {
    expect([picked, (await save({ ...boss, ...picked })).status]).toEqual([picked, 200]);
    await send('POST', 'menu/layout', bearer(MASTER), { reset: true });
    await refused({ ...OWN_PAGE, ...picked }); // the same without the login
  }
  for (const token of [ACME, HIDDEN]) for (const beside of [bearer(token), { 'x-api-key': token }]) await refused({ ...boss, ...beside });
});

test("the master token beside another space's token opens that space no more than without it, and mends a locked one but no private one", async () => {
  for (const [id, wrong] of [['acme', HIDDEN], ['hidden', ACME]] as const) for (const [method, body] of [['GET', undefined], ['POST', { authEnabled: false }]] as const) {
    expect([id, method, (await send(method, 'settings', { ...bearer(MASTER), ...space(id, wrong) }, body)).status]).toEqual([id, method, expect.any(Number)]);
    expect((await send(method, 'settings', { ...bearer(MASTER), ...space(id, wrong) }, body)).status).toBeGreaterThanOrEqual(400);
  }
});

test('the master token with the value of a space, a member or a paired oracle: its sender reads that it needs a value of its own, and nobody else does', async () => {
  const OWN = 'a value of its own';
  set({ ARRA_API_TOKEN: '', ARRA_API_KEY: '' });
  const { token } = mintMemberToken({ login: 'ann@acme.test', displayName: 'Ann', tenantId: 'acme', scope: 'write', createdBy: 'zz' });
  registerPeerToken('white', PEER, null);
  const values = [ACME, 'made-up-birch', token, PEER];
  for (const value of values) {
    set({ ORACLE_MCP_HTTP_TOKEN: value });
    for (const headers of [bearer(value), { ...boss, ...bearer(value) }]) {
      await refused(headers, OWN);
      expect((await send('GET', 'connect/members', headers)).text).toContain(OWN);
    }
    for (const other of [bearer('made-up-guess'), {}, boss, ...values.filter((v) => v !== value).map(bearer), { 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': value }]) for (const [method, path] of [['POST', 'menu/layout'], ['GET', 'connect/members'], ['GET', 'verify']] as const) {
      expect([other, (await send(method, path, other, method === 'POST' ? {} : undefined)).text.includes(OWN)]).toEqual([other, false]);
    }
  }
  for (const [id, value] of [['acme', ACME], ['default', 'made-up-default']] as const) { // beside the space's own header, which the default space needs for every request once it has a token
    set({ ORACLE_MCP_HTTP_TOKEN: value, ORACLE_TENANT_TOKENS: JSON.stringify({ [id]: value }) });
    const headers = { ...bearer(value), ...space(id, value) };
    await refused(headers, OWN);
    expect([id, (await send('GET', 'connect/members', headers)).text]).toEqual([id, expect.stringContaining(OWN)]);
  }
  set({ ...ENV, ORACLE_MCP_HTTP_TOKEN: ACME, ARRA_API_KEY: '' });
  expect((await send('GET', 'stats', bearer(ACME))).text).toContain(OWN);
  set({ ARRA_API_TOKEN: '', ARRA_API_KEY: KEY });
  expect((await send('GET', 'stats', bearer(ACME))).text).toContain(OWN);
  expect((await send('GET', 'stats', bearer('made-up-guess'))).text).not.toContain(OWN);
});
