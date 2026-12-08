/**
 * Install with dependencies, without a network (#3162): `git` is a stand-in on PATH that "clones" a local fixture folder
 * (named like the repo), the plugin index is a loopback server (available-fixture.ts) holding whatever the test says,
 * and the install dir is a temp folder. The settings database is bun's in-memory one under NODE_ENV=test.
 */
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { forgetIndexMemo } from '@/catalog/available.ts';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '@/catalog/state.ts';
import { setSetting } from '@/db/index.ts';
import install from '@/routes/plugins/install.ts';
import uninstall from '@/routes/plugins/uninstall.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { fakeIndex } from './available-fixture.ts';

export type Fixture = { name: string; manifest?: Record<string, unknown> };
export type IndexRow = { name: string; depends?: unknown };

export function installFixture(fixtures: Fixture[], rows: IndexRow[] = []) {
  const tmp = mkdtempSync(join(tmpdir(), 'arra-install-deps-'));
  const root = join(tmp, 'plugins');
  const repos = join(tmp, 'repos');
  const bin = join(tmp, 'bin');
  mkdirSync(root); mkdirSync(bin);
  for (const fixture of fixtures) pluginDir(repos, fixture.name, { description: `${fixture.name} plugin`, version: '26.12.8-alpha.1500', ...fixture.manifest });
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nfor a; do dest="$a"; done\nurl=""; for a; do case "$a" in https://*) url="$a";; esac; done\nrepo=$(basename "$url" .git)\n[ -d "${repos}/$repo" ] || { echo "fatal: repository not found" >&2; exit 128; }\ncp -R "${repos}/$repo" "$dest"\n`);
  chmodSync(join(bin, 'git'), 0o755);
  const before = { path: process.env.PATH, maw: process.env.MAW_PLUGINS_DIR };
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.MAW_PLUGINS_DIR = root;
  const index = fakeIndex({ version: 1, plugins: rows.map((row) => ({ name: row.name, repo: `acme/${row.name}`, provides: ['api'], description: `${row.name} plugin`, ...(row.depends !== undefined ? { depends: row.depends } : {}) })) });
  let reloads = 0;
  const runtimeRef = { current: { reload: async () => { reloads += 1; } } };
  const app = new Elysia().use(install.with({ runtimeRef })).use(uninstall.with({ runtimeRef }));
  const post = async (path: string, body: unknown) => {
    const res = await app.handle(new Request(`http://arra.local${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    return { status: res.status, json: await res.json() as any };
  };
  const reset = () => { for (const name of readdirSync(root)) rmSync(join(root, name), { recursive: true, force: true }); setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([root]); forgetIndexMemo(); reloads = 0; };
  return {
    root, index, post, reset, reloads: () => reloads,
    /** Folders in the install dir, not counting the dot folders (.removed holds what was set aside). */
    installed: () => readdirSync(root).filter((name) => !name.startsWith('.')).sort(),
    leftovers: () => readdirSync(root).filter((name) => name.startsWith('.installing')),
    cleanup() {
      process.env.PATH = before.path;
      if (before.maw === undefined) delete process.env.MAW_PLUGINS_DIR; else process.env.MAW_PLUGINS_DIR = before.maw;
      setSetting(PLUGIN_STATE_SETTING, null);
      configureInstalledPlugins([]);
      index.restore();
      rmSync(tmp, { recursive: true, force: true });
    },
  };
}
