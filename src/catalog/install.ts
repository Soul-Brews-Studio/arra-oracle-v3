/**
 * Install and uninstall plugins (Nat 2026-12-07: "make it can do over mcp ... enable/disable/install/uninstall").
 * Install clones a GitHub repo (`owner/repo` or its https URL, nothing else) into the install dir, the one the
 * catalog and the unified loader already search (`$MAW_PLUGINS_DIR`, else `~/.maw/plugins`, same as
 * `maw plugin install`). Its plugin.json must pass the loader's checks, and a name that is already installed or
 * built in is refused (update with `maw plugin update`). A new plugin starts OFF unless asked: installing must not
 * run its code; turning it on does.
 *
 * Uninstall moves the plugin folder to `<install dir>/.removed/<name>-<time>` instead of deleting it (nothing is
 * deleted; put it back by moving it). Only folders directly inside the install dir: built-in plugins and plugins
 * in other dirs (the repo's own `src/plugins`) are refused.
 */
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { BUILTIN_PLUGINS } from './builtin.ts';
import { forgetInstalledScan, installedPlugins, readInstalled } from './installed.ts';
import { forgetPluginChoice, savePluginChoice } from './state.ts';

const PART = /^[A-Za-z0-9_.][A-Za-z0-9_.-]{0,99}$/;
const REF = /^[A-Za-z0-9_.][A-Za-z0-9_./-]{0,99}$/;
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function installDir(): string {
  return process.env.MAW_PLUGINS_DIR || join(homedir(), '.maw', 'plugins');
}

/** "owner/repo", "github.com/owner/repo" or "https://github.com/owner/repo(.git)" -> the clone URL, or null. */
export function githubSource(source: string): string | null {
  const m = source.trim().match(/^(?:https:\/\/)?(?:github\.com\/)?([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/);
  if (!m || !PART.test(m[1]) || !PART.test(m[2]) || m[1].includes('..') || m[2].includes('..')) return null;
  return `https://github.com/${m[1]}/${m[2]}.git`;
}

type Fail = { ok: false; status: 400 | 404 | 409 | 502; error: string };
export type InstallResult = { ok: true; name: string; version?: string; dir: string; enabled: boolean } | Fail;
export type UninstallResult = { ok: true; name: string; movedTo: string } | Fail;

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

function putAside(path: string, label: string): string {
  const removed = join(installDir(), '.removed');
  mkdirSync(removed, { recursive: true });
  const to = join(removed, `${label}-${stamp()}`);
  renameSync(path, to);
  return to;
}

export async function installPlugin(input: { source?: unknown; ref?: unknown; enable?: unknown }): Promise<InstallResult> {
  const url = typeof input.source === 'string' ? githubSource(input.source) : null;
  if (!url) return { ok: false, status: 400, error: 'source must be a GitHub repo: owner/repo or https://github.com/owner/repo' };
  if (input.ref !== undefined && (typeof input.ref !== 'string' || !REF.test(input.ref))) return { ok: false, status: 400, error: 'ref must be a branch or tag name' };
  const root = installDir();
  mkdirSync(root, { recursive: true });
  const tmp = join(root, `.installing-${stamp()}`);
  const args = ['git', 'clone', '--depth', '1', ...(input.ref ? ['--branch', input.ref as string] : []), '--', url, tmp];
  const proc = Bun.spawn(args, { stdout: 'ignore', stderr: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  const timer = setTimeout(() => proc.kill(), 120_000);
  const code = await proc.exited;
  clearTimeout(timer);
  if (code !== 0) {
    const why = (await new Response(proc.stderr).text()).trim().split('\n').pop() ?? '';
    if (existsSync(tmp)) putAside(tmp, 'failed-clone');
    return { ok: false, status: 502, error: `git clone ${url} failed: ${why || `exit ${code}`}` };
  }
  const plugin = readInstalled(tmp);
  const refuse = (status: 400 | 409, error: string): Fail => { putAside(tmp, 'refused'); return { ok: false, status, error }; };
  if (!plugin) return refuse(400, 'the repo has no plugin.json the loader accepts');
  const name = plugin.def.name;
  if (!NAME.test(name)) return refuse(400, `plugin name ${JSON.stringify(name)} must be lowercase letters, digits or -`);
  if (BUILTIN_PLUGINS.some((p) => p.name === name)) return refuse(409, `${name} is a built-in plugin`);
  const dest = join(root, name);
  if (existsSync(dest) || installedPlugins().some((p) => p.def.name === name)) return refuse(409, `${name} is already installed (update it with maw plugin update ${name})`);
  renameSync(tmp, dest);
  const enabled = input.enable === true;
  savePluginChoice(name, { enabled });
  forgetInstalledScan();
  return { ok: true, name, ...(plugin.version ? { version: plugin.version } : {}), dir: dest, enabled };
}

export function uninstallPlugin(name: unknown): UninstallResult {
  if (typeof name !== 'string' || !NAME.test(name)) return { ok: false, status: 400, error: 'name must be an installed plugin name' };
  if (BUILTIN_PLUGINS.some((p) => p.name === name)) return { ok: false, status: 400, error: `${name} is built in: turn it off instead (oracle_plugin_set enabled: false)` };
  const found = installedPlugins().find((p) => p.def.name === name);
  if (!found) return { ok: false, status: 404, error: `no installed plugin named ${JSON.stringify(name)}` };
  if (found.dir !== join(installDir(), name)) {
    return { ok: false, status: 400, error: `${name} lives in ${found.dir}, outside the install dir ${installDir()}; remove it there by hand` };
  }
  const movedTo = putAside(found.dir, name);
  forgetPluginChoice(name);
  forgetInstalledScan();
  return { ok: true, name, movedTo };
}
