// What runs something on the machine, sends something out or sets where text is sent (RUNS_OR_SENDS, src/server/login-writes.ts), in both positions of ARRA_RUNS_TAKE_TOKEN:
// not set, an admin's login starts it from Studio's own page; set, only the master token does. A plain request with the login alone never does.
import { afterEach, expect, test } from 'bun:test';
import { RUNS_OR_SENDS } from '@/server/login-writes.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { HOST, MASTER, OWN_PAGE, bearer, login, serverWide, type Headers_ } from './kit.ts';

const { send, state } = await serverWide({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_TENANT_TOKENS: '{"acme":"made-up-acme"}', ARRA_RUNS_TAKE_TOKEN: undefined });
afterEach(() => { delete process.env.ARRA_RUNS_TAKE_TOKEN; });

const boss = login('boss@acme.test');
type Asked = [method: string, path: string, body?: unknown];
/** Runs, sends, and saves an address text is sent to. */
const RUNS: Asked[] = [
  ['POST', 'indexer/reindex', {}], ['POST', 'indexer/start', { model: 'zz' }], ['POST', 'indexer/vaults/ingest', { projects: ['github.com/zz/zz'] }], ['POST', 'vector/index/start', { model: 'zz' }], ['POST', 'vault/sync', {}],
  ['POST', 'plugins/install', { source: 'zz' }], ['POST', 'plugins/uninstall', { name: 'zz' }], ['POST', 'menu/source', { url: 'https://gist.github.com/zz/abcdef0123456789' }], ['DELETE', 'menu/source'], ['POST', 'menu/reload'],
  ['POST', 'arra/snapshot/create', {}], ['POST', 'arra/sync', {}], ['POST', 'arra/share', { vault: 'zz', title: 'zz', content: 'zz' }], ['POST', 'arra/vault', { action: 'zz' }], ['POST', 'arra/join', { url: 'http://zz.example.test', code: 'zz' }], ['POST', 'arra/hub', { action: 'zz' }], ['POST', 'arra/hub/invite', {}], ['POST', 'arra/hub/revoke', { id: 'zz' }], ['POST', 'arra/hubs/leave', { name: 'zz' }], ['POST', 'arra/retire', { thing: 'zz', successor: 'zy', why: 'zz' }], ['GET', 'arra/discover'], ['POST', 'send', {}],
  ['POST', 'vector/config/zz/primary'], ['DELETE', 'vector/config/zz'], ['DELETE', 'vector/collections/zz'], ['DELETE', 'vector/embedders/zz'],
  ['PATCH', 'vector/config', { embeddingEndpoint: 'http://zz.example.test' }], ['POST', 'vector/config/zz', { model: 'zz' }], ['PUT', 'vector/config/zz', { embedderService: 'zz' }], ['POST', 'vector/collections', { name: 'zz', model: 'zz' }], ['POST', 'vector/embedders/register', { name: 'zz', endpoint: 'http://zz.example.test' }], ['POST', 'vector/providers/test', { provider: 'ollama', url: 'http://zz.example.test' }],
];
const SAVES: Asked[] = [['POST', 'settings'], ['POST', 'menu/nav'], ['PUT', 'tiers'], ['PUT', 'content-types/decision'], ['PUT', 'settings/tools'], ['POST', 'plugins/catalog/zz'], ['POST', 'plugins/catalog-switch'], ['POST', 'plugins/zz/toggle'], ['PATCH', 'plugins/zz/state'], // judged by what they start: plugin-with-code.test.ts
  ['POST', 'tenants'], ['POST', 'indexer/stop'], ['POST', 'vector/index/stop'], ['POST', 'vector/config/reload'], ['POST', 'vector/config/zz/test'], ['PATCH', 'vector/collections/zz'], ['POST', 'vector/embedders/zz/test']];
/** Where plugins are listed: no login opens these, whatever the switch says. */
const INDEXES: Asked[] = [['POST', 'plugins/indexes', { name: 'zz', url: 'https://example.invalid/i.json' }], ['POST', 'plugins/indexes/action', { action: 'default', include: false }], ['PUT', 'plugins/indexes/default', { include: false }], ['DELETE', 'plugins/indexes/zz']];
const judge = (method: string, path: string, headers: Headers_, on: boolean) =>
  storeAdminDenied(new Request(`http://${HOST}/api/${path}`, { method, headers: { host: HOST, 'x-arra-peer-ip': '127.0.0.1', ...headers } }), { ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_MCP_HTTP_TOKEN: MASTER, ...(on ? { ARRA_RUNS_TAKE_TOKEN: '1' } : {}) });
const WRITES = RUNS.filter(([method]) => method !== 'GET'); // GET /api/arra/discover is judged by the owner check of /api/arra alone, below

test('the rule, route by route: the switch closes the list to a login and nothing else', () => {
  for (const [method, path] of WRITES) for (const form of [path, `v1/${path}`, `${path}/`]) {
    expect([method, form, judge(method, form, { ...boss, ...OWN_PAGE }, false)]).toEqual([method, form, null]);
    expect([method, form, judge(method, form, { ...boss, ...OWN_PAGE }, true)]).toEqual([method, form, { status: 403, error: expect.stringContaining('takes the master token') }]);
  }
  expect(judge('PUT', 'vector/config/reload', { ...boss, ...OWN_PAGE }, true)?.status).toBe(403); // a collection of that name
  for (const [method, path] of SAVES) expect([method, path, judge(method, path, { ...boss, ...OWN_PAGE }, true)]).toEqual([method, path, null]);
  for (const on of [false, true]) for (const [method, path] of [...WRITES, ...SAVES]) {
    expect([method, path, on, judge(method, path, boss, on)?.status]).toEqual([method, path, on, 403]);
    expect([method, path, on, judge(method, path, bearer(MASTER), on)]).toEqual([method, path, on, null]);
  }
});

test('the plugin indexes take the master token in both positions, and a server without a credential leaves them to the person at the machine', async () => {
  for (const on of [false, true]) for (const [method, path, body] of INDEXES) {
    if (on) process.env.ARRA_RUNS_TAKE_TOKEN = '1'; else delete process.env.ARRA_RUNS_TAKE_TOKEN;
    const got = await send(method, path, { ...boss, ...OWN_PAGE }, body);
    expect([path, on, got.status, got.text]).toEqual([path, on, 403, expect.stringContaining('takes the master token')]);
    expect(got.text).toContain('oracle_plugin_index');
    expect([path, on, [401, 403].includes((await send(method, path, bearer(MASTER), { zz: 1 })).status)]).toEqual([path, on, false]);
    expect(storeAdminDenied(new Request(`http://${HOST}/api/${path}`, { method, headers: { host: HOST, 'x-arra-peer-ip': '127.0.0.1' } }), {})).toBeNull();
  }
  expect((await send('GET', 'plugins/indexes')).status).toBe(200);
});

test('every entry of the list has a route in the test', () => {
  for (const entry of RUNS_OR_SENDS) expect([String(entry), RUNS.some(([method, path]) => entry.test(`${method} ${path}`))]).toEqual([String(entry), true]);
});

for (const [who, headers, on] of [['the login alone, switch not set', boss, false], ['the login alone, switch set', boss, true], ["the login from Studio's own page, switch set", { ...boss, ...OWN_PAGE }, true], ['nobody, switch not set', {}, false]] as Array<[string, Headers_, boolean]>) {
  test(`through the server, ${who}: every run is refused with a sentence, and nothing came of it`, async () => {
    if (on) process.env.ARRA_RUNS_TAKE_TOKEN = '1';
    const before = state();
    for (const [method, path, body] of RUNS.filter(([, path]) => who !== 'nobody, switch not set' || !path.startsWith('arra/'))) { // the command line on this machine is the owner there
      const got = await send(method, path, headers, body);
      expect([path, [401, 403].includes(got.status), JSON.parse(got.text).error]).toEqual([path, true, expect.any(String)]);
      if (on && 'x-requested-with' in headers) expect([path, got.text]).toEqual([path, expect.stringContaining('takes the master token')]);
    }
    expect(state()).toBe(before);
  });
}

/** Only those that end at a wrong name or an empty body here, so that nothing is run, sent or saved. */
const PAST: Asked[] = [['POST', 'plugins/install', {}], ['POST', 'plugins/uninstall', {}], ['POST', 'arra/vault', {}], ['POST', 'arra/hub', {}], ['GET', 'arra/discover?port=x&hosts=127.0.0.1:1'], ['POST', 'send', {}], ['PUT', 'vector/config/zz', { embedderService: 'zz' }], ['PATCH', 'vector/config', { zz: 1 }]];
test("through the server, the login from Studio's own page with the switch not set, and the master token with it set: past the rule", async () => {
  for (const [headers, on] of [[{ ...boss, ...OWN_PAGE }, false], [bearer(MASTER), true]] as Array<[Headers_, boolean]>) {
    if (on) process.env.ARRA_RUNS_TAKE_TOKEN = '1';
    for (const [method, path, body] of PAST) expect([path, on, [401, 403].includes((await send(method, path, headers, body)).status)]).toEqual([path, on, false]);
  }
});

test("a space's own token still starts a run over its own projects with the switch set", async () => {
  process.env.ARRA_RUNS_TAKE_TOKEN = '1';
  const got = await send('POST', 'indexer/vaults/ingest', { ...boss, ...OWN_PAGE, 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': 'made-up-acme' }, { projects: ['github.com/zz/zz'], space: 'acme' });
  expect(got.text).not.toContain('takes the master token');
});
