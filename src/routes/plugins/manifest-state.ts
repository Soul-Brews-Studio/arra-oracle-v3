import { existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { sanitizePluginName } from './model.ts';
import { tenantScopedPluginDirs } from './tenant.ts';
import { savePluginChoice } from '@/catalog/state.ts';
import { readManifestJson } from '@/plugins/manifest-file.ts';
import { manifestPathIn } from '@/plugins/unified-discovery.ts';
import { servedRuntimeOptions } from '@/plugins/served-runtime.ts';

/** The plugins that come with arra: files of the checkout, which a switch does not write; the saved choice holds it instead. */
const SHIPPED = join(import.meta.dir, '../../plugins');
type Dirs = string[] | undefined;

const DEFAULT_PLUGIN_DIRS = [join(homedir(), '.arra', 'plugins'), join(homedir(), '.oracle', 'plugins')];

type PluginManifest = {
  name?: string;
  enabled?: boolean;
  [key: string]: unknown;
};

function pluginDirs(): string[] {
  const configured = process.env.ARRA_PLUGIN_DIRS?.split(':').map((item) => item.trim()).filter(Boolean);
  return tenantScopedPluginDirs(configured?.length ? configured : DEFAULT_PLUGIN_DIRS);
}

function readJson(path: string): PluginManifest | null {
  try {
    return readManifestJson(path) as PluginManifest;
  } catch {
    return null;
  }
}

/** Where the loader found it (`dirs`, or those of the runtime this process serves), then the older two folders. */
function manifestPathFor(name: string, dirs: Dirs): string | null {
  const safe = sanitizePluginName(name);
  if (!safe) return null;
  const loaded = manifestPathIn(safe, dirs ?? servedRuntimeOptions.runtimeRef?.current.dirs ?? []);
  if (loaded) return loaded;
  for (const base of pluginDirs()) {
    const direct = join(base, safe, 'plugin.json');
    if (existsSync(direct)) return direct;
  }
  for (const base of pluginDirs()) {
    if (!existsSync(base)) continue;
    try {
      for (const entry of readdirSync(base)) {
        const dir = join(base, entry);
        if (!statSync(dir).isDirectory()) continue;
        const path = join(dir, 'plugin.json');
        if (!existsSync(path)) continue;
        const manifest = readJson(path);
        if (manifest?.name && sanitizePluginName(manifest.name) === safe) return path;
      }
    } catch {
      // best-effort fallback only
    }
  }
  return null;
}

/** The plugin's own name for `name` as a caller wrote it (its folder may be called otherwise): the one that switching it is judged by. */
export function pluginNameOf(name: string, dirs?: Dirs): string {
  const path = manifestPathFor(name, dirs);
  const own = path ? readJson(path)?.name : undefined;
  return typeof own === 'string' && own ? own : name;
}

export function readPluginEnabled(name: string, dirs?: Dirs): boolean | undefined {
  const path = manifestPathFor(name, dirs);
  if (!path) return undefined;
  const manifest = readJson(path);
  if (!manifest) return undefined;
  return manifest.enabled !== false;
}

/** `byChoice`: the switch was saved as a choice, not in the file, so the caller must not forget the choice. */
export function writePluginEnabled(name: string, enabled: boolean, dirs?: Dirs) {
  const path = manifestPathFor(name, dirs);
  if (!path) return null;
  const manifest = readJson(path);
  if (!manifest) return null;
  if (path.startsWith(`${SHIPPED}/`)) {
    const own = manifest.name ?? sanitizePluginName(name);
    savePluginChoice(own, { enabled });
    return { path, name: own, enabled, byChoice: true };
  }
  const next = { ...manifest, enabled };
  writeFileSync(path, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return { path, name: manifest.name ?? sanitizePluginName(name), enabled, byChoice: false };
}
