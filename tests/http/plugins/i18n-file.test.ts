/**
 * GET /api/plugins/:name/i18n/:locale (#3161): a translation catalog an installed plugin ships (plugin.json `i18n`), flat,
 * from its own folder. Served: a language the manifest names, while the plugin is on. Refused: a language it does not
 * ship, a junk language, a plugin that is off or unknown, a file that is not JSON, a symlink out of the folder.
 * The catalog list tells the Studio which languages exist (`i18n: ['en', 'th']`) without handing out file paths.
 */
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const root = mkdtempSync(join(tmpdir(), 'arra-i18n-route-'));
const tmp = join(root, 'plugins');
const outside = mkdtempSync(join(tmpdir(), 'arra-i18n-route-out-'));
const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { readCatalog } = await import('@/catalog/catalog.ts');
const { configureInstalledPlugins } = await import('@/catalog/installed.ts');
const { PLUGIN_STATE_SETTING, savePluginChoice } = await import('@/catalog/state.ts');
const { default: i18nFile } = await import('@/routes/plugins/i18n-file.ts');

beforeAll(() => {
  const dir = pluginDir(tmp, 'speaker', { description: 'says things', tier: 'extra', i18n: { en: 'locales/en.json', th: 'locales/th.json', ja: 'locales/ja.json', de: 'locales/de.json' } });
  mkdirSync(join(dir, 'locales'));
  writeFileSync(join(dir, 'locales/en.json'), JSON.stringify({ title: 'Speaker', nested: { a: 'A' } }));
  writeFileSync(join(dir, 'locales/th.json'), JSON.stringify({ title: 'ผู้พูด' }));
  writeFileSync(join(dir, 'locales/ja.json'), '{ not json');
  writeFileSync(join(outside, 'secret.json'), JSON.stringify({ title: 'STOLEN' }));
  symlinkSync(join(outside, 'secret.json'), join(dir, 'locales/de.json'));
  pluginDir(tmp, 'mute', { description: 'ships nothing', tier: 'extra' });
});
beforeEach(() => { dbMod.setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([tmp]); });
afterAll(() => {
  dbMod.closeDb();
  configureInstalledPlugins([]);
  for (const [name, value] of [['ORACLE_DATA_DIR', saved.dir], ['ORACLE_DB_PATH', saved.db]] as const) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  rmSync(root, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

const app = new Elysia().use(i18nFile);
const get = (path: string) => app.handle(new Request(`http://arra.local${path}`));

test('the catalog list says which languages a plugin has, and never where the files are', () => {
  const speaker = readCatalog().find((p) => p.name === 'speaker')!;
  expect(speaker.i18n).toEqual(['en', 'th', 'ja', 'de']);
  expect(JSON.stringify(speaker)).not.toContain('locales/');
  expect(readCatalog().find((p) => p.name === 'mute')!.i18n).toBeUndefined();
});

test('serves a language the manifest names, flat, uncached', async () => {
  const res = await get('/api/plugins/speaker/i18n/en');
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toBe('no-cache');
  expect(await res.json()).toEqual({ title: 'Speaker', 'nested.a': 'A' });
  expect(await (await get('/api/plugins/speaker/i18n/th')).json()).toEqual({ title: 'ผู้พูด' });
});

test('refuses what the plugin does not ship, junk, an unknown plugin and one that ships nothing', async () => {
  expect((await get('/api/plugins/speaker/i18n/fr')).status).toBe(404);
  expect((await get('/api/plugins/speaker/i18n/EN-us')).status).toBe(400);
  expect((await get('/api/plugins/speaker/i18n/..')).status).toBeGreaterThanOrEqual(400);
  expect((await get('/api/plugins/nobody/i18n/en')).status).toBe(404);
  expect((await get('/api/plugins/mute/i18n/en')).status).toBe(404);
});

test('a file that is not JSON, and a symlink out of the plugin folder, are 404 and never read', async () => {
  expect((await get('/api/plugins/speaker/i18n/ja')).status).toBe(404);
  const res = await get('/api/plugins/speaker/i18n/de');
  expect(res.status).toBe(404);
  expect(await res.text()).not.toContain('STOLEN');
});

test('a plugin that is off serves nothing', async () => {
  expect((await get('/api/plugins/speaker/i18n/en')).status).toBe(200);
  await savePluginChoice('speaker', { enabled: false });
  expect((await get('/api/plugins/speaker/i18n/en')).status).toBe(404);
});
