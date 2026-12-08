/**
 * Install and uninstall plugins (Nat 2026-12-07: "make it can do over mcp ... enable/disable/install/uninstall").
 * Install clones a GitHub repo (`owner/repo` or its https URL, nothing else) into the install dir, the one the
 * catalog and the unified loader already search (`$MAW_PLUGINS_DIR`, else `~/.maw/plugins`, same as
 * `maw plugin install`). Its plugin.json must pass the loader's checks, and a name that is already installed or
 * built in is refused (update with `maw plugin update`). A new plugin starts OFF unless asked: installing must not
 * run its code; turning it on does.
 *
 * Dependencies (#3162): what the plugin's `depends` names and is not there yet is installed first, from the plugin
 * indexes (install-plan.ts), and the answer lists it under `added`. A dependency in no index, a version outside the
 * range written for it, or a cycle refuses the whole install; nothing is half installed. A dependency that is there
 * but off is listed under `off`.
 *
 * Uninstall moves the plugin folder to `<install dir>/.removed/<name>-<time>` instead of deleting it (nothing is
 * deleted; put it back by moving it). A plugin that others on depend on is refused (409, `dependents`) unless `force`.
 * Only folders directly inside the install dir: built-in plugins and plugins
 * in other dirs (the repo's own `src/plugins`) are refused.
 */
import { existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { BUILTIN_PLUGINS } from './builtin.ts';
import { readCatalog } from './catalog.ts';
import { neededBy } from './dependents.ts';
import { githubSource } from './github-source.ts';
import { NAME, REF, installDir, putAside, type Fail } from './install-fs.ts';
import { planInstall } from './install-plan.ts';
import { forgetInstalledScan, installedPlugins } from './installed.ts';
import { forgetPluginChoice, savePluginChoice } from './state.ts';

export { githubSource, installDir };

/** A plugin put in the install dir, for the answer. */
export interface Installed { name: string; version?: string; dir: string; enabled: boolean; source: string }
export type InstallResult =
  | { ok: true; name: string; version?: string; dir: string; enabled: boolean; added: Installed[]; off: string[] }
  | Fail;
export type UninstallResult = { ok: true; name: string; movedTo: string; orphaned: string[] } | Fail;

export async function installPlugin(input: { source?: unknown; ref?: unknown; enable?: unknown }): Promise<InstallResult> {
  const url = typeof input.source === 'string' ? githubSource(input.source) : null;
  if (!url) return { ok: false, status: 400, error: 'source must be a GitHub repo: owner/repo or https://github.com/owner/repo' };
  if (input.ref !== undefined && (typeof input.ref !== 'string' || !REF.test(input.ref))) return { ok: false, status: 400, error: 'ref must be a branch or tag name' };
  const plan = await planInstall(url, input.ref as string | undefined, (input.source as string).trim());
  if (!plan.ok) return plan;
  const root = installDir();
  const taken = plan.steps.find((step) => existsSync(join(root, step.name)));
  if (taken) {
    for (const step of plan.steps) putAside(step.tmp, 'refused');
    return { ok: false, status: 409, error: `${taken.name} is already installed (update it with maw plugin update ${taken.name})` };
  }
  const enabled = input.enable === true;
  const done: Installed[] = plan.steps.map((step) => { // dependencies first, the plugin asked for last
    const dest = join(root, step.name);
    renameSync(step.tmp, dest);
    savePluginChoice(step.name, { enabled });
    return { name: step.name, ...(step.version ? { version: step.version } : {}), dir: dest, enabled, source: step.repo };
  });
  forgetInstalledScan();
  const { source: _source, ...mine } = done[done.length - 1];
  return { ok: true, ...mine, added: done.slice(0, -1), off: plan.off };
}

export function uninstallPlugin(name: unknown, options: { force?: unknown } = {}): UninstallResult {
  if (typeof name !== 'string' || !NAME.test(name)) return { ok: false, status: 400, error: 'name must be an installed plugin name' };
  if (BUILTIN_PLUGINS.some((p) => p.name === name)) return { ok: false, status: 400, error: `${name} is built in: turn it off instead (oracle_plugin_set enabled: false)` };
  const found = installedPlugins().find((p) => p.def.name === name);
  if (!found) return { ok: false, status: 404, error: `no installed plugin named ${JSON.stringify(name)}` };
  if (found.dir !== join(installDir(), name)) {
    return { ok: false, status: 400, error: `${name} lives in ${found.dir}, outside the install dir ${installDir()}; remove it there by hand` };
  }
  const catalog = readCatalog();
  const needed = neededBy(name, catalog, 'uninstalling it', options.force); // #3162
  if (needed) return needed;
  const orphaned = catalog.filter((plugin) => (plugin.depends ?? []).includes(name) && !plugin.enabled).map((plugin) => plugin.name);
  const movedTo = putAside(found.dir, name);
  forgetPluginChoice(name);
  forgetInstalledScan();
  return { ok: true, name, movedTo, orphaned };
}
