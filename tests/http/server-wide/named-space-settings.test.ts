// POST /api/settings/ under a named space: the space's own token, API key or sign-in, or an admin. A space that has none has only the admin.
import { expect, test } from 'bun:test';
import { MASTER, OWN_PAGE, bearer, login, serverWide, type Headers_ } from './kit.ts';

const { send, sqlite } = await serverWide({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_TENANT_TOKENS: '{"acme":"made-up-acme"}', ORACLE_TENANT_API_KEYS: '{"birch":"made-up-birch"}' });
sqlite.prepare("INSERT INTO tenants (id, name, created_at, updated_at) VALUES ('cedar', 'cedar', 1, 1)").run();
const space = (id: string, more: Headers_ = {}): Headers_ => ({ 'x-oracle-tenant': id, ...more });
const saved = () => JSON.stringify(sqlite.query("SELECT key, value FROM settings WHERE key LIKE '%auth%' OR key LIKE '%locale%' ORDER BY key").all());

test('no credential of the space: refused, no password and no language is set', async () => {
  const before = saved();
  for (const headers of [{}, space('cedar'), space('cedar', OWN_PAGE), space('acme'), space('birch'), space('cedar', { 'x-oracle-tenant-token': 'made-up-acme' }), space('birch', { 'x-api-key': 'made-up-wrong' })]) {
    const { status } = await send('POST', 'settings', headers, { newPassword: ['zz', 'made', 'up'].join('-'), authEnabled: true, locale: 'th' });
    expect([headers, [400, 401, 403].includes(status)]).toEqual([headers, true]);
  }
  expect(saved()).toBe(before);
});
test("the space's own token or key, the master token and an admin's login: saved", async () => {
  for (const headers of [space('acme', { 'x-oracle-tenant-token': 'made-up-acme' }), space('birch', { 'x-api-key': 'made-up-birch' }), space('cedar', bearer(MASTER)), space('cedar', { ...login('boss@acme.test'), ...OWN_PAGE }), bearer(MASTER)]) {
    expect([headers, (await send('POST', 'settings', headers, { locale: 'th' })).status]).toEqual([headers, 200]);
  }
});
test('a space with its sign-in lock on: its session saves, a session of another space does not', async () => {
  const lock = { newPassword: ['zz', 'made', 'up'].join('-'), authEnabled: true, localBypass: false };
  expect((await send('POST', 'settings', space('cedar', bearer(MASTER)), lock)).status).toBe(200);
  const signedIn = await send('POST', 'auth/login', space('cedar'), { password: lock.newPassword });
  const cookie = signedIn.headers.get('set-cookie')!.split(';')[0]!;
  expect((await send('POST', 'settings', space('cedar', { ...OWN_PAGE, cookie }), { locale: 'en' })).status).toBe(200);
  expect((await send('POST', 'settings', space('cedar', { ...OWN_PAGE, cookie: 'oracle_session=v2.zz.zz' }), { locale: 'en' })).status).toBe(401);
  expect((await send('POST', 'settings', space('cedar', { ...OWN_PAGE, cookie }), { localBypass: true })).status).toBe(200); // reads from this machine need no sign-in now, a write still does
  expect((await send('POST', 'settings', space('cedar', { ...OWN_PAGE, cookie: 'oracle_session=v2.zz.zz' }), { locale: 'en' })).status).toBe(401);
  expect((await send('POST', 'settings', space('acme', { cookie, 'x-oracle-tenant-token': 'made-up-wrong' }), { locale: 'en' })).status).toBe(400);
  expect((await send('POST', 'settings', { cookie }, { locale: 'en' })).status).toBe(401); // the default space is the owner's
});
