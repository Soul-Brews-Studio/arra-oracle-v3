/** Finding plugin folders (split out of unified-loader.ts, which re-exports all of it). */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeUnifiedPluginManifest, type NormalizedUnifiedPluginManifest } from './unified-manifest.ts';
import { isContainedPluginPath, resolveContainedPluginEntry } from './path-containment.ts';
import { defaultUnifiedPluginDirs } from './plugin-dirs.ts';
import { readManifestJson } from './manifest-file.ts';
import { hostRefusal } from './sdk/manifest.ts';

export interface LoadedUnifiedPlugin {
  manifest: NormalizedUnifiedPluginManifest;
  dir: string;
  entryPath: string;
  /** Why the plugin does not run (an `sdk` range this server does not satisfy, a `host.needs` it does not have): shown as its `degraded` status. */
  refused?: string;
}

export interface DiscoveryOptions { dirs?: string[]; warn?: (message: string) => void }

export function warnUnified(options: Pick<DiscoveryOptions, 'warn'>, message: string): void {
  options.warn?.(`[unified-plugin] ${message}`);
}

let pluginSwitch: ((name: string, manifestEnabled: boolean) => boolean) | null = null;
/** Set at server start (src/catalog/boot.ts): the plugin catalog's switch decides; plugin.json `enabled` is its default. */
export function setUnifiedPluginSwitch(next: typeof pluginSwitch): void { pluginSwitch = next; }
/** Whether this process's loader loads the plugin: the switch above when one is set, else plugin.json `enabled`. */
export const unifiedPluginOn = (name: string, manifestEnabled: boolean): boolean => (pluginSwitch ? pluginSwitch(name, manifestEnabled) : manifestEnabled);

let rescanned: (() => void) | null = null;
/**
 * Set at server start (src/catalog/boot.ts): called each time the plugin folders are read again (boot, the watcher's
 * reload, runtime.reload()), so what the catalog kept from the last read (page files, tabs, page chains) goes with it
 * and follows the same signal as the routes and MCP tools (#3154).
 */
export function setUnifiedRescanListener(next: (() => void) | null): void { rescanned = next; }

/** `{ off }`: this copy is switched off. It keeps its name: an older copy in a later folder does not run in its place. */
async function readPluginDir(dir: string, options: DiscoveryOptions): Promise<LoadedUnifiedPlugin | { off: string } | null> {
  const path = join(dir, 'plugin.json');
  if (!existsSync(path)) return null;
  try {
    const raw = await Bun.file(path).json();
    const manifest = normalizeUnifiedPluginManifest(raw);
    if (!unifiedPluginOn(manifest.name, manifest.enabled !== false)) return { off: manifest.name };
    const declaredSdk = typeof (raw as { sdk?: unknown }).sdk === 'string' ? (raw as { sdk: string }).sdk : undefined;
    const refused = hostRefusal(manifest.name, manifest.host, declaredSdk);
    if (refused) warnUnified(options, `${dir}: ${refused}; it will not run`);
    return { manifest, dir, entryPath: resolveContainedPluginEntry(dir, manifest.entry), ...(refused && { refused }) };
  } catch (error) {
    warnUnified(options, `skipped ${dir}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** The plugin.json the loader takes for `name` from these folders: the first copy it can read, on or off. */
export function manifestPathIn(name: string, dirs: string[]): string | null {
  for (const base of dirs) {
    let entries: string[];
    try { entries = readdirSync(base).filter((entry) => !entry.startsWith('.')).sort(); } catch { continue; }
    for (const entry of entries) {
      const dir = join(base, entry);
      if (!isContainedPluginPath(base, dir)) continue;
      try {
        const path = join(dir, 'plugin.json');
        if (normalizeUnifiedPluginManifest(readManifestJson(path)).name === name) return path;
      } catch { /* not a plugin folder, or one the loader skips too */ }
    }
  }
  return null;
}

export async function discoverUnifiedPluginManifests(options: DiscoveryOptions = {}): Promise<LoadedUnifiedPlugin[]> {
  rescanned?.();
  const found: LoadedUnifiedPlugin[] = [];
  const seen = new Set<string>();
  for (const baseDir of options.dirs ?? defaultUnifiedPluginDirs()) {
    if (!existsSync(baseDir)) continue;
    let entries: Array<{ name: string; isDirectory(): boolean; isSymbolicLink(): boolean }>;
    try {
      // by name: a disk lists a folder in an order of its own, and plugins load in this one
      entries = readdirSync(baseDir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
    } catch (error) {
      warnUnified(options, `skipped ${baseDir}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    for (const entry of entries) {
      if ((!entry.isDirectory() && !entry.isSymbolicLink()) || entry.name.startsWith('.')) continue;
      const pluginDir = join(baseDir, entry.name);
      if (!isContainedPluginPath(baseDir, pluginDir)) { warnUnified(options, `skipped ${pluginDir}: plugin directory symlink escapes plugin root`); continue; }
      const loaded = await readPluginDir(pluginDir, options);
      const name = loaded && ('off' in loaded ? loaded.off : loaded.manifest.name);
      if (!loaded || !name || seen.has(name)) continue;
      seen.add(name);
      if (!('off' in loaded)) found.push(loaded);
    }
  }
  return found;
}
