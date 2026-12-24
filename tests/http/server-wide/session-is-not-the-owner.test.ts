// A sign-in (a password or a passkey: both end in the same oracle_session) opens its own space's lock and is never the owner of the server, alone or beside a login.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { RUNS_OR_SENDS, TOKEN_ONLY } from '@/server/login-writes.ts';
import { HOST, MASTER, OWN_PAGE, WRITES, bearer, login, serverWide, type Headers_ } from './kit.ts';
import { scanRoutes } from '../../../scripts/gen-routes.ts';
import { routeName } from '@/server/token-ways.ts';

const { send, state, sqlite } = await serverWide({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ARRA_RUNS_TAKE_TOKEN: '1' });
sqlite.prepare("INSERT INTO tenants (id, name, created_at, updated_at) VALUES ('cedar', 'cedar', 1, 1)").run();
const LISTED = scanRoutes().routes.filter((r) => r.method !== 'WS').map((r) => ({ method: r.method, at: r.path.replace(/:\w+\??/g, 'zz') }))
  .filter(({ method, at }) => [...RUNS_OR_SENDS, ...TOKEN_ONLY].some((route) => route.test(routeName(new Request(`http://${HOST}${at}`, { method })))));
const relayed = { 'x-forwarded-for': '100.64.0.7' }, boss = { ...login('boss@acme.test'), ...OWN_PAGE };
const cookies: Record<string, Headers_> = {};

beforeAll(async () => {
  for (const [name, space] of Object.entries({ default: {}, cedar: { 'x-oracle-tenant': 'cedar' } } as Record<string, Headers_>)) {
    const password = ['zz', name, 'word'].join('-');
    expect((await send('POST', 'settings', { ...bearer(MASTER), ...space }, { newPassword: password, authEnabled: true, localBypass: false })).status).toBe(200);
    const signedIn = await send('POST', 'auth/login', space, { password });
    cookies[name] = { ...space, cookie: signedIn.headers.get('set-cookie')!.split(';')[0]! };
    expect((await send('GET', 'settings', cookies[name])).status).toBe(200); // it is a good session
  }
});
afterAll(() => { sqlite.query("DELETE FROM settings WHERE key LIKE '%auth%'").run(); });

for (const name of ['default', 'cedar']) for (const [who, more] of [['alone', { ...relayed, ...OWN_PAGE }], ["beside an admin's login", boss], ["beside another person's login", { ...login('ann@acme.test'), ...OWN_PAGE }]] as Array<[string, Headers_]>) {
  test(`the session of ${name}, ${who}: every route of the lists is refused, and nothing came of it`, async () => {
    expect(LISTED.length).toBeGreaterThan(30);
    const before = state(); // 422: a body that is none, read before the owner is asked for under /api/arra
    for (const { method, at } of LISTED) expect([method, at, [400, 401, 403, 422].includes((await send(method, at.replace(/^\/api\//, ''), { ...cookies[name], ...more }, method === 'GET' ? undefined : {})).status)]).toEqual([method, at, true]);
    if (who !== "beside an admin's login") for (const [method, path, body] of WRITES) expect([method, path, [401, 403].includes((await send(method, path, { ...cookies[name], ...more }, body)).status)]).toEqual([method, path, true]);
    expect(state()).toBe(before);
  });
}
