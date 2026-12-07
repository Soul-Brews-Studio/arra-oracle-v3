/**
 * POST /api/plugins/install and /uninstall (oracle_plugin_install / oracle_plugin_uninstall): only GitHub sources,
 * a new plugin starts off, a name already installed or built in is refused, uninstall moves the folder to .removed
 * (nothing deleted) and refuses built-ins. `git` is a stand-in on PATH that "clones" a local fixture, so no network.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { githubSource } from '../../../src/catalog/install.ts';
import { configureInstalledPlugins } from '../../../src/catalog/installed.ts';
import { PLUGIN_STATE_SETTING, readPluginState } from '../../../src/catalog/state.ts';
import { setSetting } from '../../../src/db/index.ts';
import install from '../../../src/routes/plugins/install.ts';
import uninstall from '../../../src/routes/plugins/uninstall.ts';
import { pluginDir } from '../../plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-install-'));
const root = join(tmp, 'plugins');
const fixtures = join(tmp, 'fixtures');
const bin = join(tmp, 'bin');
mkdirSync(root); mkdirSync(bin);
pluginDir(fixtures, 'solar', { description: 'solar panels', menu: [{ label: 'Solar', path: '/solar', section: 'workspace' }] });
pluginDir(fixtures, 'map3d', { description: 'pretends to be built in' });
// git clone --depth 1 [--branch R] -- https://github.com/owner/<repo>.git <dest>: copy fixtures/<repo>, or fail.
writeFileSync(join(bin, 'git'), `#!/bin/sh\nfor a; do dest="$a"; done\nurl=""; for a; do case "$a" in https://*) url="$a";; esac; done\nrepo=$(basename "$url" .git)\n[ -d "${fixtures}/$repo" ] || { echo "fatal: repository not found" >&2; exit 128; }\ncp -R "${fixtures}/$repo" "$dest"\n`);
chmodSync(join(bin, 'git'), 0o755);
const env = { path: process.env.PATH, maw: process.env.MAW_PLUGINS_DIR };
process.env.PATH = `${bin}:${process.env.PATH}`;
process.env.MAW_PLUGINS_DIR = root;
let reloads = 0;
const runtimeRef = { current: { reload: async () => { reloads += 1; } } };
const app = new Elysia().use(install.with({ runtimeRef })).use(uninstall.with({ runtimeRef }));
const post = async (path: string, body: unknown) => {
  const res = await app.handle(new Request(`http://arra.local${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() as any };
};

beforeEach(() => { setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([root]); reloads = 0; });
afterAll(() => {
  process.env.PATH = env.path;
  if (env.maw === undefined) delete process.env.MAW_PLUGINS_DIR; else process.env.MAW_PLUGINS_DIR = env.maw;
  setSetting(PLUGIN_STATE_SETTING, null);
  configureInstalledPlugins([]);
  rmSync(tmp, { recursive: true });
});

test('only GitHub repos are a source', () => {
  expect(githubSource('laris-co/solar')).toBe('https://github.com/laris-co/solar.git');
  expect(githubSource('https://github.com/laris-co/solar.git')).toBe('https://github.com/laris-co/solar.git');
  expect(githubSource('github.com/laris-co/solar/')).toBe('https://github.com/laris-co/solar.git');
  for (const bad of ['https://evil.example/a/b', '/opt/plugins/solar', '../x/y', 'a/b/c', '-x/y', 'a b/c']) expect(githubSource(bad)).toBeNull();
});

test('install clones into the install dir; the plugin starts off and the runtime reloads', async () => {
  const res = await post('/api/plugins/install', { source: 'laris-co/solar' });
  expect(res.status).toBe(200);
  expect(res.json).toMatchObject({ ok: true, name: 'solar', version: '1.0.0', dir: join(root, 'solar'), enabled: false, reloaded: true });
  expect(res.json.next).toContain('oracle_plugin_set');
  expect(existsSync(join(root, 'solar', 'plugin.json'))).toBe(true);
  expect(readPluginState().solar).toEqual({ enabled: false });
  expect(reloads).toBe(1);
  const again = await post('/api/plugins/install', { source: 'laris-co/solar' });
  expect(again.status).toBe(409);
  expect(again.json.error).toContain('already installed');
});

test('bad sources, missing repos and built-in names are refused; nothing is left in the install dir', async () => {
  expect((await post('/api/plugins/install', { source: 'https://evil.example/a/b' })).status).toBe(400);
  expect((await post('/api/plugins/install', { source: 'a/b', ref: '--upload-pack=x' })).status).toBe(400);
  const missing = await post('/api/plugins/install', { source: 'laris-co/nothing-here' });
  expect(missing.status).toBe(502);
  expect(missing.json.error).toContain('repository not found');
  const builtin = await post('/api/plugins/install', { source: 'someone/map3d' });
  expect(builtin.status).toBe(409);
  expect(builtin.json.error).toBe('map3d is a built-in plugin');
  expect(readdirSync(root).filter((d) => d.startsWith('.installing'))).toEqual([]);
});

test('uninstall moves the folder to .removed and forgets the switch; built-ins and unknown names are refused', async () => {
  const res = await post('/api/plugins/uninstall', { name: 'solar' });
  expect(res.status).toBe(200);
  expect(res.json).toMatchObject({ ok: true, name: 'solar', reloaded: true });
  expect(res.json.movedTo).toStartWith(join(root, '.removed', 'solar-'));
  expect(existsSync(join(res.json.movedTo, 'plugin.json'))).toBe(true);
  expect(existsSync(join(root, 'solar'))).toBe(false);
  expect(readPluginState().solar).toBeUndefined();
  expect((await post('/api/plugins/uninstall', { name: 'map3d' })).json.error).toContain('turn it off instead');
  expect((await post('/api/plugins/uninstall', { name: 'solar' })).status).toBe(404);
});
