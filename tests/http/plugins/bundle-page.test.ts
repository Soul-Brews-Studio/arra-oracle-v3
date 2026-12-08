/**
 * Page types of plugin.json `pages[]` (docs/design/plugin-sdk.md): `mjs` is a scene, `mjs` with kind "dom" a plain DOM
 * box, `bundle` (+ `css`) a prebuilt React page. The catalog turns each into a page chain with its kind, and
 * GET /api/plugins/:name/ui/:file serves the bundle and its stylesheet, and nothing else the manifest does not name.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { readCatalog } from '@/catalog/catalog.ts';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '@/catalog/state.ts';
import { setSetting } from '@/db/index.ts';
import uiFile from '@/routes/plugins/ui-file.ts';
import { buildFixture } from '@tests/fixtures/plugin-react-page/build.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-bundle-page-'));
const app = new Elysia().use(uiFile);
const get = (path: string) => app.handle(new Request(`http://arra.local${path}`));
const fixture = () => readCatalog().find((p) => p.name === 'fixture-page')!;

beforeEach(async () => {
  setSetting(PLUGIN_STATE_SETTING, null);
  const dir = await buildFixture(tmp);
  writeFileSync(join(dir, 'unnamed.css'), '.x{}');
  configureInstalledPlugins([tmp]);
});
afterAll(() => { setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([]); rmSync(tmp, { recursive: true }); });

test('a bundle page is a react chain with its stylesheet, an mjs page with kind dom is a dom chain', () => {
  expect(fixture().pageChains).toEqual([
    { path: '/fixture', kind: 'react', css: '/api/plugins/fixture-page/ui/fixture.page.css', modules: [{ plugin: 'fixture-page', url: '/api/plugins/fixture-page/ui/fixture.page.mjs' }] },
    { path: '/fixture-dom', kind: 'dom', modules: [{ plugin: 'fixture-page', url: '/api/plugins/fixture-page/ui/dom.page.mjs' }] },
  ]);
  expect(fixture().menu?.map((m) => m.path)).toEqual(['/fixture', '/fixture-dom']);
});

test('the bundle and its stylesheet are served with their own types; a css the manifest does not name is not', async () => {
  const js = await get('/api/plugins/fixture-page/ui/fixture.page.mjs');
  expect(js.status).toBe(200);
  expect(js.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
  expect(await js.text()).toContain('"@arra/ui"');
  const css = await get('/api/plugins/fixture-page/ui/fixture.page.css');
  expect(css.status).toBe(200);
  expect(css.headers.get('content-type')).toBe('text/css; charset=utf-8');
  expect((await get('/api/plugins/fixture-page/ui/unnamed.css')).status).toBe(404);
});

test('turning the plugin off closes its files too', async () => {
  setSetting(PLUGIN_STATE_SETTING, JSON.stringify({ 'fixture-page': { enabled: false } }));
  expect(fixture().enabled).toBe(false);
  expect((await get('/api/plugins/fixture-page/ui/fixture.page.mjs')).status).toBe(404);
});

test('a manifest that names a css or a bundle with a folder or a wrong type gets no page for it', async () => {
  const { readInstalled } = await import('@/catalog/installed.ts');
  const dir = join(tmp, 'fixture-page');
  const manifest = JSON.parse(await Bun.file(join(dir, 'plugin.json')).text());
  manifest.pages = [
    { path: '/a', bundle: '../x.mjs' }, { path: '/b', bundle: 'b.wasm' },
    { path: '/c', bundle: 'c.mjs', css: 'c.mjs' }, { path: '/d', mjs: 'd.mjs', css: 'd.css', kind: 'dom' },
  ];
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify(manifest));
  expect(readInstalled(dir)?.def.pages).toEqual([{ path: '/c', bundle: 'c.mjs' }, { path: '/d', mjs: 'd.mjs', kind: 'dom' }]);
});

test('a plugin whose ONLY page is a bundle serves its files (the Forum, #3148): uiFiles was true only for an .mjs page', async () => {
  const dir = join(tmp, 'fixture-page');
  const manifest = JSON.parse(await Bun.file(join(dir, 'plugin.json')).text());
  manifest.pages = [{ path: '/fixture', bundle: 'fixture.page.mjs', css: 'fixture.page.css' }];
  manifest.menu = [{ section: 'workspace', label: 'Fixture', path: '/fixture' }];
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify(manifest));
  expect(fixture().uiFiles).toBe(true);
  expect((await get('/api/plugins/fixture-page/ui/fixture.page.mjs')).status).toBe(200);
  expect((await get('/api/plugins/fixture-page/ui/fixture.page.css')).status).toBe(200);
});
