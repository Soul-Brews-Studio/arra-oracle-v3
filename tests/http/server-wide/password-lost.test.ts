// A space is locked, its password is lost and this machine needs a sign-in too: the owner's token reads the settings and opens the lock, for the default
// space and a named one, from this machine and from another. A login does not, and a space with a token of its own asks for that token first.
import { beforeEach, expect, test } from 'bun:test';
import { MASTER, OWN_PAGE, bearer, login, serverWide, type Headers_ } from './kit.ts';

const { send, sqlite } = await serverWide({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_TENANT_TOKENS: '{"acme":"made-up-acme","hidden":"made-up-hidden"}', ORACLE_PRIVATE_SPACES: 'hidden' });
sqlite.prepare("INSERT INTO tenants (id, name, created_at, updated_at) VALUES ('cedar', 'cedar', 1, 1), ('acme', 'acme', 1, 1)").run();
const master = bearer(MASTER), boss = { ...login('boss@acme.test'), ...OWN_PAGE };
const FROM: Record<string, Headers_> = { 'this machine': {}, 'another machine': { 'x-arra-peer-ip': '100.64.0.9', host: 'box.tailnet-name.ts.net' }, 'the relay': { 'x-forwarded-for': '100.64.0.7' } };
const SPACES: Record<string, Headers_> = { default: {}, cedar: { 'x-oracle-tenant': 'cedar' } };
const clear = () => sqlite.query("DELETE FROM settings WHERE key LIKE '%auth%'").run();
const lock = async (space: Headers_) => { clear(); expect((await send('POST', 'settings', { ...master, ...space }, { newPassword: ['made', 'up', 'lost'].join('-'), authEnabled: true, localBypass: false })).status).toBe(200); };
beforeEach(clear);

for (const [name, space] of Object.entries(SPACES)) for (const [where, headers] of Object.entries(FROM)) test(`${name}, from ${where}: read, the lock off, the password removed, a tool switched`, async () => {
  const ask = (method: string, path: string, body?: unknown, who = master) => send(method, path, { ...headers, ...space, ...who }, body);
  await lock(space);
  expect((await ask('GET', 'settings', undefined, {} as never)).status).toBe(401);
  const read = await ask('GET', 'settings');
  expect([read.status, JSON.parse(read.text)]).toEqual([200, expect.objectContaining({ authEnabled: true, hasPassword: true })]);
  expect((await ask('GET', 'settings/tools')).status).toBe(200);
  expect((await ask('POST', 'settings/tools/toggle', { disable: ['oracle_reflect'] })).status).toBe(200);
  expect((await ask('POST', 'settings/tools/toggle', { enable: ['oracle_reflect'] })).status).toBe(200);
  const off = await ask('POST', 'settings', { authEnabled: false });
  expect([off.status, JSON.parse(off.text)]).toEqual([200, expect.objectContaining({ authEnabled: false, hasPassword: true })]);
  await lock(space);
  const removed = await ask('POST', 'settings', { removePassword: true });
  expect([removed.status, JSON.parse(removed.text)]).toEqual([200, expect.objectContaining({ authEnabled: false, hasPassword: false })]);
});

test("an admin's login is asked for the sign-in and for the current password", async () => {
  await lock({});
  expect((await send('GET', 'settings', boss)).status).toBe(401);
  expect((await send('POST', 'settings', boss, { authEnabled: false })).status).toBe(401);
  await send('POST', 'settings', master, { localBypass: true });
  expect((await send('POST', 'settings', { ...OWN_PAGE, ...login('boss@acme.test'), 'x-forwarded-for': '127.0.0.1' }, { removePassword: true })).status).toBe(400);
});

test('a space with a token of its own: the master token alone does not open it, private or not', async () => {
  for (const id of ['acme', 'hidden']) {
    const space = { 'x-oracle-tenant': id }, own = { ...space, 'x-oracle-tenant-token': `made-up-${id}` };
    for (const [method, body] of [['GET', undefined], ['POST', { authEnabled: false }]] as const) {
      expect([id, method, [400, 401, 403, 404].includes((await send(method, 'settings', { ...space, ...master }, body)).status)]).toEqual([id, method, true]);
      expect([id, method, (await send(method, 'settings', { ...own, ...master }, body)).status]).toEqual([id, method, 200]);
    }
  }
});
