// ARRA_RUNS_TAKE_TOKEN=1: a plugin with code of its own is switched on with the master token; off, and a plugin that brings only pages and menu
// entries, with an admin's login from Studio's own page. Judged from plugin.json and the saved choices, and by everything the change starts.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { MASTER, OWN_PAGE, bearer, login, serverWide, type Headers_ } from './kit.ts';

const dirs = tempDir('zz-plugin-code-');
const { send } = await serverWide({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ARRA_PLUGIN_DIRS: dirs, ARRA_RUNS_TAKE_TOKEN: '1' });
const { configureInstalledPlugins } = await import('@/catalog/installed.ts');
const { readCatalog } = await import('@/catalog/catalog.ts');
const { PLUGIN_STATE_SETTING } = await import('@/catalog/state.ts');
const { getSetting, setSetting } = await import('@/db/index.ts');
const boss = { ...login('boss@acme.test'), ...OWN_PAGE }, master = bearer(MASTER);
const WHY = 'this plugin runs its own code here';

const page = { pages: [{ path: '/zz-show', bundle: 'zz.mjs' }], menu: [{ label: 'ZZ', path: '/zz-show' }] };
const CODE: Record<string, object> = {
  'zz-server': { server: { command: 'zz' } }, 'zz-hook': { lifecycle: { init: 'init' } }, 'zz-api': { apiRoutes: [{ path: '/api/zz', handler: 'hit' }] },
  'zz-tool': { mcpTools: [{ name: 'zz_tool', description: 'zz', inputSchema: {}, handler: 'hit', enabled: false }] },
};
const text = { configSchema: { type: 'object', properties: { url: { type: 'string' }, size: { type: 'number' } } } };
const write = (folder: string, manifest: object | string) => {
  mkdirSync(join(dirs, folder), { recursive: true });
  writeFileSync(join(dirs, folder, 'plugin.json'), typeof manifest === 'string' ? manifest : JSON.stringify({ name: folder, version: '1.0.0', entry: './index.js', enabled: false, ...manifest }));
};
beforeEach(() => {
  for (const [name, manifest] of Object.entries(CODE)) write(name, manifest);
  write('zz-show', { ...page, ...text });
  write('zz-waits', { lifecycle: { init: 'init' }, depends: ['zz-show'], enabled: true }); // on, and waiting for zz-show
  write('zz-unreadable', '{ "name": "zz-unreadable", ');
  write('zz-other-folder', { name: 'zz-named', lifecycle: { init: 'init' } });
  setSetting(PLUGIN_STATE_SETTING, null);
  configureInstalledPlugins([dirs]);
});
afterEach(() => { process.env.ARRA_RUNS_TAKE_TOKEN = '1'; setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([]); });

type Ask = (name: string, enabled: boolean) => [method: string, path: string, body: unknown];
const WAYS: Record<string, Ask> = {
  catalog: (name, enabled) => ['POST', `plugins/catalog/${name}`, { enabled }], state: (name, enabled) => ['PATCH', `plugins/${name}/state`, { enabled }],
  toggle: (name, enabled) => ['POST', `plugins/${name}/toggle`, { enabled }], bulk: (name, enabled) => ['POST', 'plugins/catalog-switch', { enabled, names: [name] }],
};
const ask = async (headers: Headers_, [method, path, body]: ReturnType<Ask>) => { const got = await send(method, path, headers, body); return { status: got.status, error: JSON.parse(got.text).error as string | undefined }; };
const on = (name: string) => { configureInstalledPlugins([dirs]); return readCatalog().find((plugin) => plugin.name === name)?.enabled; };
/** Without zz-waits, zz-show starts nothing but itself. */
const alone = () => write('zz-waits', { enabled: false });

for (const [way, to] of Object.entries(WAYS)) test(`${way}: on with code takes the token, on with pages only and off take the login`, async () => {
  alone();
  for (const name of Object.keys(CODE)) {
    const refused = await ask(boss, to(name, true));
    expect([name, refused.status, refused.error, on(name)]).toEqual([name, 403, expect.stringContaining(WHY), false]);
    expect([name, (await ask(master, to(name, true))).status, on(name)]).toEqual([name, 200, true]);
    expect([name, (await ask(boss, to(name, false))).status, on(name)]).toEqual([name, 200, false]);
  }
  expect([(await ask(boss, to('zz-show', true))).status, on('zz-show')]).toEqual([200, true]);
});

test('a built-in plugin: off and on again with the login', async () => {
  const name = readCatalog().find((plugin) => plugin.source === 'builtin' && !plugin.required && plugin.enabled && !plugin.dependents.length)!.name;
  for (const enabled of [false, true]) expect([(await ask(boss, WAYS.catalog!(name, enabled))).status, on(name)]).toEqual([200, enabled]);
});

test('several at once: one with code, and nothing of the request is saved', async () => {
  alone();
  for (const body of [{ enabled: true, names: ['zz-show', 'zz-hook'] }, { enabled: true, all: true }, { enabled: true, all: true, except: ['zz-hook'] }]) {
    expect(await ask(boss, ['POST', 'plugins/catalog-switch', body])).toEqual({ status: 403, error: expect.stringContaining(WHY) });
    expect([on('zz-show'), on('zz-hook'), getSetting(PLUGIN_STATE_SETTING) || null]).toEqual([false, false, null]);
  }
  expect((await ask(boss, ['POST', 'plugins/catalog-switch', { enabled: false, names: ['zz-show', 'zz-hook'] }])).status).toBe(200);
});

test('by a side way: a plugin that waits for this one, and what was chosen forgotten', async () => {
  const waits = await ask(boss, WAYS.catalog!('zz-show', true));
  expect([waits.status, waits.error, on('zz-waits')]).toEqual([403, expect.stringContaining('(zz-waits)'), false]);
  write('zz-hook', { ...CODE['zz-hook'], enabled: true });
  setSetting(PLUGIN_STATE_SETTING, '{"zz-hook":{"enabled":false}}');
  expect([await ask(boss, ['POST', 'plugins/catalog/zz-hook', { reset: true }]), on('zz-hook')]).toEqual([{ status: 403, error: expect.stringContaining(WHY) }, false]);
});

/** On, with code, waiting for zz-show, and something the catalog holds against it; the second of each pair is what else is installed. */
const HELD: Record<string, [object | string, Record<string, object>]> = {
  'a page path that another one serves': [{ pages: [{ path: '/zz-taken', bundle: 'zz.mjs' }] }, { 'zz-a-first': { pages: [{ path: '/zz-taken', bundle: 'zz.mjs' }], menu: [{ label: 'ZZ', path: '/zz-taken' }], enabled: true } }],
  'a plugin it extends that is off': [{ extends: 'zz-server' }, {}],
  'a plugin it extends that is not there': [{ extends: 'zz-nowhere' }, {}],
  'a wait of two steps': [{ depends: ['zz-middle'] }, { 'zz-middle': { ...page, pages: [{ path: '/zz-middle', bundle: 'zz.mjs' }], menu: [], depends: ['zz-show'], enabled: true } }],
};
for (const [what, [manifest, beside]] of Object.entries(HELD)) test(`one that waits for this one counts as started, also with ${what}`, async () => {
  for (const [name, other] of Object.entries({ ...beside, 'zz-waits': { lifecycle: { init: 'init' }, depends: ['zz-show'], enabled: true, ...(manifest as object) } })) write(name, other);
  const got = await ask(boss, WAYS.catalog!('zz-show', true));
  for (const name of Object.keys(beside)) write(name, { enabled: false });
  expect([got.status, got.error, on('zz-show')]).toEqual([403, expect.stringContaining('zz-waits'), false]);
});

test('a plugin.json that begins with a byte order mark is read as the loader reads it', async () => {
  write('zz-waits', `\uFEFF${JSON.stringify({ name: 'zz-waits', version: '1.0.0', entry: './index.js', enabled: true, lifecycle: { init: 'init' }, depends: ['zz-show'] })}`);
  expect((await ask(boss, WAYS.catalog!('zz-show', true))).error).toContain('(zz-waits)');
});

test('a setting with the name of something every object has is one nobody declared', async () => {
  for (const key of ['constructor', 'toString', '__proto__']) {
    const got = await send('POST', 'plugins/catalog/zz-show', boss, JSON.parse(`{"config":{"${key}":"http://zz.example.test"}}`));
    expect([key, got.status, getSetting(PLUGIN_STATE_SETTING) || null]).toEqual([key, 403, null]);
  }
});

test('one that cannot be read, is not there, or has another name than its folder counts as one with code', async () => {
  for (const name of ['zz-unreadable', 'zz-nowhere']) for (const to of Object.values(WAYS)) expect([name, (await ask(boss, to(name, true))).error]).toEqual([name, expect.stringContaining(WHY)]);
  const before = readFileSync(join(dirs, 'zz-other-folder/plugin.json'), 'utf8');
  expect((await ask(boss, WAYS.state!('zz-other-folder', true))).error).toContain('(zz-named)');
  expect(readFileSync(join(dirs, 'zz-other-folder/plugin.json'), 'utf8')).toBe(before);
});

test('a setting: free text takes the token, a number the login, and neither switches anything', async () => {
  const save = (headers: Headers_, config: object) => ask(headers, ['POST', 'plugins/catalog/zz-show', { config }]);
  expect(await save(boss, { url: 'http://zz.example.test', size: 1 })).toEqual({ status: 403, error: expect.stringContaining('(url)') });
  expect(getSetting(PLUGIN_STATE_SETTING) || null).toBeNull();
  expect([(await save(boss, { size: 2 })).status, (await save(master, { url: 'http://zz.example.test' })).status, on('zz-show')]).toEqual([200, 200, false]);
});

test('the switch not set: the login does all of it from the own page, and none of it as a plain request', async () => {
  delete process.env.ARRA_RUNS_TAKE_TOKEN;
  for (const to of Object.values(WAYS)) {
    expect((await ask(login('boss@acme.test'), to('zz-hook', true))).status).toBe(403);
    expect([(await ask(boss, to('zz-hook', true))).status, on('zz-hook')]).toEqual([200, true]);
    expect((await ask(boss, to('zz-hook', false))).status).toBe(200);
  }
});
