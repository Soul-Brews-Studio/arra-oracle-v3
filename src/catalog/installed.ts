/**
 * Installed plugins, read from the same dirs the unified loader searches (src/plugins/plugin-dirs.ts plus the
 * plugins shipped in src/plugins), so the catalog lists what the server would load. Unlike the loader it keeps the
 * ones that are off: the Plugins page and oracle_plugin_set need them to turn them back on. Same rule for a name
 * found twice: the first copy wins, but a copy that is off gives way to a later one that is on.
 *
 * The dirs are set at server start (configureInstalledPlugins); until then, and in tests, the list is empty. A scan is
 * kept for a few seconds, since the header asks on every page load.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readManifestJson } from '../plugins/manifest-file.ts';
import { isContainedPluginPath } from '../plugins/path-containment.ts';
import { providesOf } from '../plugins/provides.ts';
import { manifestSurfaces, normalizeUnifiedPluginManifest } from '../plugins/unified-manifest.ts';
import { i18nFilesOf } from '../plugins/sdk/i18n-manifest.ts';
import { extendsTarget } from './extends.ts';
import { manifestRunsCode } from './runs-code.ts';
import type { ConfigField, MenuEntry, PluginDef, PluginPage, Tier } from './types.ts';

export interface InstalledPlugin {
  def: PluginDef;
  version?: string;
  dir: string;
  manifestEnabled: boolean;
  surfaces: string[];
  /** It makes this server run code of its own (turn-on.ts). */
  runsCode: boolean;
}

const KEEP_MS = 3000;
let dirs: string[] = [];
let kept: { at: number; list: InstalledPlugin[] } | null = null;
let fixed: InstalledPlugin[] | null = null;

export function configureInstalledPlugins(next: string[]): void { dirs = [...next]; kept = null; }
export function setInstalledPluginsForTests(list: InstalledPlugin[] | null): void { fixed = list; kept = null; }
/** Drop the kept scan (after a plugin.json changed). */
export function forgetInstalledScan(): void { kept = null; }

export function installedPlugins(): InstalledPlugin[] {
  if (fixed) return fixed;
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.list;
  kept = { at: Date.now(), list: scanPluginDirs(dirs) };
  return kept.list;
}

export function scanPluginDirs(baseDirs: string[]): InstalledPlugin[] {
  const byName = new Map<string, InstalledPlugin>();
  for (const base of baseDirs) {
    let entries: string[];
    try { entries = existsSync(base) ? readdirSync(base) : []; } catch { continue; }
    for (const entry of entries) {
      if (entry.startsWith('.')) continue; // .installing-*, .removed: install.ts's own folders
      const dir = join(base, entry);
      if (!existsSync(join(dir, 'plugin.json')) || !isContainedPluginPath(base, dir)) continue;
      const plugin = readInstalled(dir);
      if (!plugin) continue;
      if (!byName.has(plugin.def.name)) byName.set(plugin.def.name, plugin); // the first copy, on or off, as the loader takes it
    }
  }
  return [...byName.values()].sort((a, b) => a.def.name.localeCompare(b.def.name));
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
const TIERS: Tier[] = ['core', 'standard', 'extra'];
/** A module file in the plugin's own folder: no directories, no dot files. */
/** Files a plugin may serve beside its pages: modules, a WASM app (wasm-bindgen glue + .wasm) and its assets. */
export const UI_FILE = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(mjs|js|wasm|json|png|webp|jpg|svg|css)$/;

function menuOf(raw: unknown[]): MenuEntry[] {
  return raw.filter(isRecord).map((item) => ({
    ...(typeof item.section === 'string' ? { section: item.section } : {}),
    label: String(item.label),
    path: String(item.path),
    ...(strings(item.also).length ? { also: strings(item.also) } : {}),
    ...(typeof item.order === 'number' ? { order: item.order } : {}),
    ...(item.hidden === true || item.group === 'hidden' ? { hidden: true } : {}),
  }));
}

function pagesOf(raw: unknown): PluginPage[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord).flatMap((page) => {
    if (typeof page.path !== 'string' || !page.path.startsWith('/')) return [];
    const mjs = typeof page.mjs === 'string' && UI_FILE.test(page.mjs) ? page.mjs : undefined;
    const react = typeof page.react === 'string' ? page.react : undefined;
    const bundle = typeof page.bundle === 'string' && UI_FILE.test(page.bundle) && /\.m?js$/.test(page.bundle) ? page.bundle : undefined;
    const css = bundle && typeof page.css === 'string' && UI_FILE.test(page.css) && page.css.endsWith('.css') ? page.css : undefined;
    if (!mjs && !react && !bundle) return [];
    return [{
      path: page.path,
      ...(mjs ? { mjs } : {}), ...(react ? { react } : {}),
      ...(bundle ? { bundle } : {}), ...(css ? { css } : {}),
      ...(mjs && !bundle && page.kind === 'dom' ? { kind: 'dom' as const } : {}),
    }];
  });
}

/** configSchema.properties (JSON Schema) + config (the values) -> one field per setting, its value as the default. */
function configOf(schema: unknown, values: unknown): Record<string, ConfigField> {
  const props = isRecord(schema) && isRecord(schema.properties) ? schema.properties : {};
  const given = isRecord(values) ? values : {};
  const out: Record<string, ConfigField> = {};
  for (const [key, prop] of Object.entries(props)) {
    if (!isRecord(prop)) continue;
    const type = prop.type === 'integer' ? 'number' : prop.type;
    if (type !== 'number' && type !== 'string' && type !== 'boolean') continue;
    out[key] = {
      type,
      ...(key in given ? { default: given[key] } : 'default' in prop ? { default: prop.default } : {}),
      ...(typeof prop.description === 'string' ? { description: prop.description } : {}),
      ...(Array.isArray(prop.enum) ? { enum: prop.enum } : {}),
      ...(typeof prop.minimum === 'number' ? { minimum: prop.minimum } : {}),
      ...(typeof prop.maximum === 'number' ? { maximum: prop.maximum } : {}),
    };
  }
  return out;
}

/** One plugin dir as a catalog definition, or null when its plugin.json does not pass the loader's checks. */
export function readInstalled(dir: string): InstalledPlugin | null {
  let raw: unknown;
  try { raw = readManifestJson(join(dir, 'plugin.json')); } catch { return null; }
  let manifest: ReturnType<typeof normalizeUnifiedPluginManifest>;
  try { manifest = normalizeUnifiedPluginManifest(raw); } catch { return null; }
  const extra = raw as Record<string, unknown>;
  const def: PluginDef = {
    name: manifest.name,
    what: manifest.description ?? '',
    tier: TIERS.includes(manifest.tier as Tier) ? (manifest.tier as Tier) : 'extra',
    ...(manifest.depends.length ? { depends: manifest.depends } : {}),
    ...(manifest.dependRanges ? { dependRanges: manifest.dependRanges } : {}),
    ...(manifest.apiRoutes.length ? { api: manifest.apiRoutes.map((route) => route.path) } : {}),
    pages: pagesOf(extra.pages),
    provides: providesOf({ ...manifest, pages: pagesOf(extra.pages), embedder: extra.embedder }),
    menu: menuOf(manifest.menu as unknown[]),
    config: configOf(manifest.configSchema, manifest.config),
    ...(strings(extra.hooks).length ? { hooks: strings(extra.hooks) } : {}),
    ...(typeof extra.extends === 'string' ? { extends: extendsTarget(extra.extends) } : {}),
    ...(i18nFilesOf(manifest.i18n) ? { i18n: i18nFilesOf(manifest.i18n) } : {}),
    ...(strings(extra.ui).some((file) => UI_FILE.test(file)) ? { ui: strings(extra.ui).filter((file) => UI_FILE.test(file)) } : {}),
  };
  return { def, version: manifest.version, dir, manifestEnabled: manifest.enabled !== false, surfaces: manifestSurfaces(manifest), runsCode: manifestRunsCode(extra) };
}
