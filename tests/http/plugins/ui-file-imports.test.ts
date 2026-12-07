/**
 * GET /api/plugins/:name/ui/:file for the modules a page imports beside it. A page module may `import "./x.mjs"`;
 * the browser then asks for /api/plugins/<name>/ui/x.mjs, which is served only when the manifest lists it in `ui[]`
 * (brain-view: brain.mjs imports brain-data.mjs, brain-time.mjs, ...). A name in `ui[]` with a folder or a leading dot
 * is dropped when the manifest is read, so it can never widen what is served.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { readCatalog } from '../../../src/catalog/catalog.ts';
import { configureInstalledPlugins } from '../../../src/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '../../../src/catalog/state.ts';
import { setSetting } from '../../../src/db/index.ts';
import uiFile from '../../../src/routes/plugins/ui-file.ts';
import { pluginDir } from '../../plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-ui-imports-'));
const dir = pluginDir(tmp, 'brainy', {
  description: 'a Memory view', tier: 'extra',
  pages: [{ path: '/map?view=brainy', mjs: 'brainy.mjs' }],
  ui: ['brainy-time.mjs', '../escape.mjs', '.hidden.mjs', 'notes.txt'],
});
writeFileSync(join(dir, 'brainy.mjs'), 'import { t } from "./brainy-time.mjs";\nexport default { name: "brainy", mount: () => ({}) };\n');
writeFileSync(join(dir, 'brainy-time.mjs'), 'export const t = "time";\n');
writeFileSync(join(dir, 'other.mjs'), 'export const other = 1;\n');

const app = new Elysia().use(uiFile);
const get = (path: string) => app.handle(new Request(`http://arra.local${path}`));

beforeEach(() => { setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([tmp]); });
afterAll(() => {
  setSetting(PLUGIN_STATE_SETTING, null);
  configureInstalledPlugins([]);
  rmSync(tmp, { recursive: true });
});

test('a module the manifest lists in ui[] is served beside the page that imports it', async () => {
  const res = await get('/api/plugins/brainy/ui/brainy-time.mjs');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
  expect(await res.text()).toContain('"time"');
});

test('ui[] keeps plain module names only: folders, dot files and other types are dropped when read', () => {
  const brainy = readCatalog().find((p) => p.name === 'brainy');
  expect(brainy?.ui).toEqual(['brainy-time.mjs']);
  expect(brainy?.pageChains).toEqual([{ path: '/map?view=brainy', modules: [{ plugin: 'brainy', url: '/api/plugins/brainy/ui/brainy.mjs' }] }]);
});

test('a module in the folder that neither pages[] nor ui[] names is still refused', async () => {
  const res = await get('/api/plugins/brainy/ui/other.mjs');
  expect(res.status).toBe(404);
  expect((await res.json() as { error: string }).error).toBe('the plugin does not name that file in pages[].mjs or ui[]');
});
