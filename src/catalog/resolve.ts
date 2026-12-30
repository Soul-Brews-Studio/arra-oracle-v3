/**
 * Built-in definitions + installed manifests + what was saved -> the catalog: one entry per plugin, on or off and why,
 * settings with their values, extends applied. Pure (no database, no files): ./catalog.ts feeds it the real inputs,
 * and src/menu/studio-nav.ts builds the default header from the built-ins alone.
 *
 * Same name, built-in and installed: one plugin. The build keeps its menu and pages unless the manifest brings pages
 * of its own (replace: same name wins) or a menu entry that names a section; the manifest adds its server half
 * (MCP tools, API). That is oracle-dig today: its Studio page is in the build, its tools and route in the plugin repo Soul-Brews-Studio/arra-oracle-dig.
 */
import { CORE_VERSION } from '../plugins/core-version.ts';
import { satisfies } from '../plugins/dependency-spec.ts';
import { providesOf } from '../plugins/provides.ts';
import { alterBase, ownMenu, ownPages, type AlterTarget } from './extends.ts';
import type { CatalogPlugin, ConfigField, PluginDef, PluginSource, PluginStateMap } from './types.ts';

export interface InstalledLike { def: PluginDef; version?: string; manifestEnabled: boolean; surfaces: string[] }

export interface ResolveInput {
  builtin: PluginDef[];
  installed?: InstalledLike[];
  saved?: PluginStateMap;
  /** Why a server extension is off for a reason of its own (ORACLE_DISABLE_EXTENSION, a missing env), if it is. */
  extensionOff?: (extension: string) => string | undefined;
}

interface Working extends AlterTarget {
  source: PluginSource;
  version?: string;
  manifestEnabled: boolean;
  surfaces: string[];
  /** Its .mjs pages come from its own folder (served by /api/plugins/:name/ui/:file), not the Studio build. */
  ownFiles: boolean;
}

const unique = (list: string[]) => [...new Set(list)];
const needs = (def: PluginDef) => unique([...(def.depends ?? []), ...(def.extends ? [def.extends] : [])]);
const union = (key: 'depends' | 'api' | 'hooks', a: PluginDef, b: PluginDef) => {
  const all = unique([...(a[key] ?? []), ...(b[key] ?? [])]);
  return all.length ? { [key]: all } : {};
};

/** A def's `provides`, else derived from what it declares (pages -> page, api -> api, menu -> menu). */
const defProvides = (def: PluginDef): string[] => def.provides ?? providesOf({ pages: def.pages, apiRoutes: def.api, menu: def.menu });

function mergeInstalled(base: PluginDef, inst: PluginDef): PluginDef {
  const basePaths = new Set((base.menu ?? []).map((entry) => entry.path));
  const replacing = (inst.menu ?? []).filter((entry) => entry.section !== undefined);
  const replaced = new Set(replacing.map((entry) => entry.path));
  const adding = (inst.menu ?? []).filter((entry) => entry.section === undefined && !basePaths.has(entry.path));
  return {
    ...base,
    ...union('depends', base, inst),
    ...(base.dependRanges || inst.dependRanges ? { dependRanges: { ...base.dependRanges, ...inst.dependRanges } } : {}),
    ...union('api', base, inst),
    ...union('hooks', base, inst),
    menu: [...(base.menu ?? []).filter((entry) => !replaced.has(entry.path)), ...replacing, ...adding],
    pages: inst.pages?.length ? inst.pages : base.pages,
    ...(inst.i18n ? { i18n: inst.i18n } : {}),
    provides: unique([...defProvides(base), ...(inst.provides ?? [])]),
    config: { ...(base.config ?? {}), ...(inst.config ?? {}) },
    ...(inst.extends ? { extends: inst.extends } : {}),
  };
}

function working(input: ResolveInput): Working[] {
  const out = new Map<string, Working>();
  const fresh = () => ({ children: [] as string[], chains: [], configDefaults: {} });
  for (const def of input.builtin) {
    out.set(def.name, { ...fresh(), def, source: 'builtin', manifestEnabled: true, surfaces: [], ownFiles: false });
  }
  for (const inst of input.installed ?? []) {
    const base = out.get(inst.def.name);
    const common = { version: inst.version, manifestEnabled: inst.manifestEnabled, surfaces: inst.surfaces };
    out.set(inst.def.name, base
      ? { ...base, ...common, def: mergeInstalled(base.def, inst.def), source: 'builtin+installed', ownFiles: !!inst.def.pages?.length }
      : { ...fresh(), ...common, def: inst.def, source: 'installed', ownFiles: true });
  }
  return [...out.values()];
}

/** Dependencies (and the base a plugin extends) first. Plugins in a cycle are returned in `cyclic`. */
function ordered(list: Working[]): { order: Working[]; cyclic: Set<string> } {
  const byName = new Map(list.map((w) => [w.def.name, w]));
  const order: Working[] = [];
  const seen = new Set<string>();
  const cyclic = new Set<string>();
  const visit = (w: Working, path: string[]) => {
    if (seen.has(w.def.name)) return;
    const at = path.indexOf(w.def.name);
    if (at >= 0) { for (const name of path.slice(at)) cyclic.add(name); return; }
    for (const dep of needs(w.def)) { const next = byName.get(dep); if (next) visit(next, [...path, w.def.name]); }
    if (!seen.has(w.def.name)) { seen.add(w.def.name); order.push(w); }
  };
  for (const w of list) visit(w, []);
  return { order, cyclic };
}

type State = { enabled: boolean; why?: string };

function decide(w: Working, input: ResolveInput, state: Map<string, State>, known: Set<string>, cyclic: Set<string>, versionOf: (name: string) => string | undefined): State {
  const own = input.saved?.[w.def.name];
  // A plugin split out of an older one takes the old one's saved switch until it has its own (a `knowledge` off means all its pages off).
  const old = w.def.legacy ? input.saved?.[w.def.legacy] : undefined;
  const saved = own?.enabled === undefined && old?.enabled !== undefined ? { ...own, enabled: old.enabled } : own;
  const extOff = (w.def.extensions ?? []).map((ext) => input.extensionOff?.(ext)).find(Boolean);
  if (w.def.required) return { enabled: true, why: extOff ?? 'required: cannot be turned off' };
  if (cyclic.has(w.def.name)) return { enabled: false, why: 'dependency cycle' };
  if (!(saved?.enabled ?? w.manifestEnabled)) {
    return { enabled: false, why: saved?.enabled === false ? 'turned off' : 'off in its plugin.json' };
  }
  const missing = needs(w.def).find((dep) => state.get(dep)?.enabled !== true);
  if (missing) return { enabled: false, why: `needs ${missing}, which is ${known.has(missing) ? 'off' : 'missing'}` };
  for (const [dep, range] of Object.entries(w.def.dependRanges ?? {})) { // a dependency in the wrong version is as good as missing: nothing of this plugin mounts (#3162)
    const version = versionOf(dep);
    if (version !== undefined && !satisfies(version, range)) return { enabled: false, why: `needs ${dep} ${range}, which is ${version}` };
  }
  return extOff ? { enabled: false, why: extOff } : { enabled: true };
}

/**
 * One page path, one plugin. Core knowledge took /memory on 2026-12-08 while the installed memory-tiers plugin still
 * declared it: Studio's own route shadowed the plugin's page, the header got two "Tiers" tabs, and a menu save bound
 * the tab to the wrong one (Memory vanished). A plugin that is on and declares a page an earlier one already serves is
 * refused, built-ins first, with the reason. A plugin that extends another wraps that page on purpose: not a clash.
 */
function refusePageClashes(list: Working[], state: Map<string, State>) {
  const owner = new Map<string, string>();
  const rank = (w: Working) => (w.source === 'installed' ? 1 : 0);
  for (const w of [...list].sort((a, b) => rank(a) - rank(b))) {
    if (!state.get(w.def.name)?.enabled) continue;
    const paths = (w.def.pages ?? []).map((page) => page.path);
    const taken = paths.find((path) => owner.has(path) && owner.get(path) !== w.def.extends);
    if (taken) { state.set(w.def.name, { enabled: false, why: `page ${taken} is already served by ${owner.get(taken)}` }); continue; }
    for (const path of paths) if (!owner.has(path)) owner.set(path, w.def.name);
  }
}

export function resolveCatalog(input: ResolveInput): CatalogPlugin[] {
  const list = working(input);
  const byName = new Map(list.map((w) => [w.def.name, w]));
  const baseOf = (w: Working) => (w.def.extends ? byName.get(w.def.extends) : undefined);
  const moduleUrl = (plugin: string, file: string) =>
    byName.get(plugin)?.ownFiles ? `/api/plugins/${plugin}/ui/${file}` : `/plugins/${file}`;
  for (const w of list) {
    w.chains = (ownPages(w.def, baseOf(w)?.def) ?? []).filter((page) => page.bundle || page.mjs)
      .map((page) => ({
        path: page.path,
        kind: page.bundle ? 'react' as const : page.kind === 'dom' ? 'dom' as const : 'scene' as const,
        ...(page.bundle && page.css ? { css: moduleUrl(w.def.name, page.css) } : {}),
        modules: [{ plugin: w.def.name, url: moduleUrl(w.def.name, (page.bundle ?? page.mjs)!) }],
      }));
  }
  const { order, cyclic } = ordered(list);
  const state = new Map<string, State>();
  const known = new Set(byName.keys());
  const versionOf = (name: string) => { const dep = byName.get(name); return dep ? dep.version ?? CORE_VERSION : undefined; }; // a built-in is at arra's own version
  for (const w of order) {
    const decided = decide(w, input, state, known, cyclic, versionOf);
    state.set(w.def.name, decided);
    const base = baseOf(w);
    if (decided.enabled && base) alterBase(base, w.def, moduleUrl);
  }
  refusePageClashes(list, state);
  return list.map((w) => {
    const base = baseOf(w)?.def;
    const s = state.get(w.def.name) ?? { enabled: false, why: 'dependency cycle' };
    const savedConfig = input.saved?.[w.def.name]?.config ?? {};
    const config: Record<string, ConfigField & { value: unknown }> = {};
    for (const [key, field] of Object.entries(w.def.config ?? {})) {
      const fallback = key in w.configDefaults ? w.configDefaults[key] : field.default;
      config[key] = { ...field, ...(fallback !== undefined ? { default: fallback } : {}), value: key in savedConfig ? savedConfig[key] : fallback };
    }
    const { config: _declared, i18n, ...def } = w.def;
    return {
      ...def,
      ...(i18n ? { i18n: Object.keys(i18n) } : {}),
      provides: defProvides(w.def),
      menu: ownMenu(w.def, base),
      pages: ownPages(w.def, base),
      source: w.source,
      ...(w.version ? { version: w.version } : {}),
      enabled: s.enabled,
      ...(s.why ? { why: s.why } : {}),
      surfaces: w.surfaces,
      config,
      children: w.children,
      dependents: list.filter((other) => (other.def.depends ?? []).includes(w.def.name)).map((other) => other.def.name),
      pageChains: w.chains,
      restartToApply: (w.def.extensions?.length ?? 0) > 0,
      // a bundle-only plugin (no mjs page) serves its bundle and css too: the fixture had both kinds, which hid it
      uiFiles: w.ownFiles && (w.def.pages ?? []).some((page) => page.mjs || page.bundle),
    };
  });
}
