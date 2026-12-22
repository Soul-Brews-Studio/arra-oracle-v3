// What runs something on the machine or sends something out (RUNS_OR_SENDS, src/server/login-writes.ts), in both positions of ARRA_RUNS_TAKE_TOKEN:
// not set, an admin's login starts it from Studio's own page; set, only the master token does. A plain request with the login alone never does.
import { afterEach, expect, test } from 'bun:test';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { HOST, MASTER, OWN_PAGE, bearer, login, serverWide, type Headers_ } from './kit.ts';

const { send, state } = await serverWide({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_TENANT_TOKENS: '{"acme":"made-up-acme"}', ARRA_RUNS_TAKE_TOKEN: undefined });
afterEach(() => { delete process.env.ARRA_RUNS_TAKE_TOKEN; });

const boss = login('boss@acme.test');
const RUNS: Array<[path: string, body: unknown]> = [
  ['indexer/reindex', {}], ['indexer/start', { model: 'zz' }], ['indexer/vaults/ingest', { projects: ['github.com/zz/zz'] }], ['vector/index/start', { model: 'zz' }], ['vault/sync', {}],
  ['plugins/install', { source: 'zz' }], ['plugins/uninstall', { name: 'zz' }], ['arra/snapshot/create', {}], ['arra/sync', {}], ['arra/share', { vault: 'zz', title: 'zz', content: 'zz' }], ['arra/vault', { action: 'zz' }], ['send', {}],
];
const SAVES = ['settings', 'menu/nav', 'tiers', 'content-types/decision', 'plugins/catalog/zz', 'plugins/indexes', 'vector/config', 'tenants', 'indexer/stop', 'vector/index/stop'];
const judge = (path: string, headers: Headers_, on: boolean) =>
  storeAdminDenied(new Request(`http://${HOST}/api/${path}`, { method: 'POST', headers: { host: HOST, 'x-arra-peer-ip': '127.0.0.1', ...headers } }), { ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_MCP_HTTP_TOKEN: MASTER, ...(on ? { ARRA_RUNS_TAKE_TOKEN: '1' } : {}) });

test('the rule, route by route: the switch closes the runs to a login and nothing else', () => {
  for (const [path] of RUNS) for (const form of [path, `v1/${path}`, `${path}/`]) {
    expect([form, judge(form, { ...boss, ...OWN_PAGE }, false)]).toEqual([form, null]);
    expect([form, judge(form, { ...boss, ...OWN_PAGE }, true)]).toEqual([form, { status: 403, error: expect.stringContaining('takes the master token') }]);
  }
  for (const path of SAVES) expect([path, judge(path, { ...boss, ...OWN_PAGE }, true)]).toEqual([path, null]);
  for (const on of [false, true]) for (const path of [...RUNS.map(([run]) => run), ...SAVES]) {
    expect([path, on, judge(path, boss, on)?.status]).toEqual([path, on, 403]);
    expect([path, on, judge(path, bearer(MASTER), on)]).toEqual([path, on, null]);
  }
});

for (const [who, headers, on] of [['the login alone, switch not set', boss, false], ['the login alone, switch set', boss, true], ["the login from Studio's own page, switch set", { ...boss, ...OWN_PAGE }, true], ['nobody, switch not set', {}, false]] as Array<[string, Headers_, boolean]>) {
  test(`through the server, ${who}: every run is refused with a sentence, and nothing came of it`, async () => {
    if (on) process.env.ARRA_RUNS_TAKE_TOKEN = '1';
    const before = state();
    for (const [path, body] of RUNS.filter(([path]) => who !== 'nobody, switch not set' || !path.startsWith('arra/'))) { // the command line on this machine is the owner there
      const got = await send('POST', path, headers, body);
      expect([path, [401, 403].includes(got.status), JSON.parse(got.text).error]).toEqual([path, true, expect.any(String)]);
      if (on && 'x-requested-with' in headers) expect([path, got.text]).toEqual([path, expect.stringContaining('takes the master token')]);
    }
    expect(state()).toBe(before);
  });
}

test("through the server, the login from Studio's own page with the switch not set, and the master token with it set: past the rule", async () => {
  for (const [headers, on] of [[{ ...boss, ...OWN_PAGE }, false], [bearer(MASTER), true]] as Array<[Headers_, boolean]>) {
    if (on) process.env.ARRA_RUNS_TAKE_TOKEN = '1';
    for (const path of ['plugins/install', 'plugins/uninstall', 'arra/vault', 'send']) expect([path, on, [401, 403].includes((await send('POST', path, headers, {})).status)]).toEqual([path, on, false]);
  }
});

test("a space's own token still starts a run over its own projects with the switch set", async () => {
  process.env.ARRA_RUNS_TAKE_TOKEN = '1';
  const got = await send('POST', 'indexer/vaults/ingest', { ...boss, ...OWN_PAGE, 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': 'made-up-acme' }, { projects: ['github.com/zz/zz'], space: 'acme' });
  expect(got.text).not.toContain('takes the master token');
});
