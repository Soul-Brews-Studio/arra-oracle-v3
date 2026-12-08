/**
 * A plugin whose only page is a bundle (no `mjs` page next to it) still has its bundle and stylesheet served. The fixture
 * plugin of bundle-page.test.ts has a DOM page too, which hid that `uiFiles` was true only for a plugin with an `mjs` page:
 * the Fleet log plugin (#3147) is bundle-only and its page file answered "no installed plugin of that name serves UI files".
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '@/catalog/state.ts';
import { setSetting } from '@/db/index.ts';
import uiFile from '@/routes/plugins/ui-file.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-bundle-only-'));
const app = new Elysia().use(uiFile);
const get = (path: string) => app.handle(new Request(`http://arra.local${path}`));

beforeAll(() => {
  setSetting(PLUGIN_STATE_SETTING, null);
  const dir = join(tmp, 'bundle-only');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify({
    name: 'bundle-only', version: '0.1.0', entry: './index.ts', tier: 'extra',
    pages: [{ path: '/bundle-only', bundle: 'page.mjs', css: 'page.css' }],
  }));
  writeFileSync(join(dir, 'index.ts'), 'export default () => ({ ok: true });\n');
  writeFileSync(join(dir, 'page.mjs'), 'export default { name: "bundle-only", Page() { return null; } };\n');
  writeFileSync(join(dir, 'page.css'), '.x{}\n');
  configureInstalledPlugins([tmp]);
});
afterAll(() => { setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([]); rmSync(tmp, { recursive: true }); });

test('the bundle and the stylesheet of a bundle-only plugin are served with their own types', async () => {
  const js = await get('/api/plugins/bundle-only/ui/page.mjs');
  expect([js.status, js.headers.get('content-type')]).toEqual([200, 'text/javascript; charset=utf-8']);
  const css = await get('/api/plugins/bundle-only/ui/page.css');
  expect([css.status, css.headers.get('content-type')]).toEqual([200, 'text/css; charset=utf-8']);
});

test('a file the manifest does not name is still refused', async () => {
  writeFileSync(join(tmp, 'bundle-only', 'other.mjs'), 'export {};\n');
  expect((await get('/api/plugins/bundle-only/ui/other.mjs')).status).toBe(404);
});
