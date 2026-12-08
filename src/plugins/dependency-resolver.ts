/**
 * Plugin dependencies at load time (#3162). `sortPluginsByDependencies` orders the loaded plugins so a dependency comes
 * before whoever needs it, and degrades (sets `refused`, the field the loader already obeys: no routes, tools, init or
 * `host.plugins.call` target, status `degraded` with the reason) every plugin that cannot have what it needs:
 *
 *   missing       no loaded plugin, no core built-in, nothing known by that name
 *   off           an installed plugin that is switched off (the catalog says so, ./dependency-external.ts)
 *   out of range  its version does not satisfy the range written in `depends` (./dependency-spec.ts)
 *   degraded      the dependency itself is refused or degraded: a dependent of a degraded plugin is degraded too
 *   cycle         a plugin that needs itself, directly or through others: every plugin in the loop is refused
 *
 * A core built-in (`viz-data`, `knowledge`, ...) is present at arra's own version, so `views` depending on `viz-data`
 * loads clean. Never throws; the plugins stay in the list (a degraded plugin shows on the Plugins page with its reason).
 */
import { currentExternalLookup, type ExternalLookup } from './dependency-external.ts';
import { needText, satisfies } from './dependency-spec.ts';
import type { LoadedUnifiedPlugin, UnifiedPluginStatus } from './unified-loader.ts';

export interface PluginDependencyResolverOptions {
  warn?: (message: string) => void;
  /** Plugins that are not loaded but may be depended on (core built-ins, installed ones that are off). Default: the live catalog, else the built-ins. */
  external?: ExternalLookup;
}

const reasonOf = (plugin: LoadedUnifiedPlugin): string => plugin.refused ?? 'degraded';

/** Depth-first, dependencies first; an edge back into the path is a cycle and is skipped here (findCycles reports it). */
function order(plugins: LoadedUnifiedPlugin[], byName: Map<string, LoadedUnifiedPlugin>): LoadedUnifiedPlugin[] {
  const sorted: LoadedUnifiedPlugin[] = [];
  const state = new Map<string, 'visited' | 'visiting'>();
  const visit = (plugin: LoadedUnifiedPlugin) => {
    const name = plugin.manifest.name;
    if (state.has(name)) return;
    state.set(name, 'visiting');
    for (const dependency of plugin.manifest.depends) {
      const next = byName.get(dependency);
      if (next) visit(next);
    }
    state.set(name, 'visited');
    sorted.push(plugin);
  };
  plugins.forEach(visit);
  return sorted;
}

/** name -> `dependency cycle: a -> b -> a`, for every plugin that sits in a loop (strongly connected, or needing itself). */
function findCycles(plugins: LoadedUnifiedPlugin[], byName: Map<string, LoadedUnifiedPlugin>): Map<string, string> {
  const edges = (name: string) => byName.get(name)!.manifest.depends.filter((dep) => byName.has(dep));
  const reaches = (from: string, to: string, seen = new Set<string>()): string[] | null => {
    for (const next of edges(from)) {
      if (next === to) return [from, to];
      if (seen.has(next)) continue;
      seen.add(next);
      const rest = reaches(next, to, seen);
      if (rest) return [from, ...rest];
    }
    return null;
  };
  const found = new Map<string, string>();
  for (const { manifest } of plugins) {
    const path = reaches(manifest.name, manifest.name);
    if (path) found.set(manifest.name, `dependency cycle: ${path.join(' -> ')}`);
  }
  return found;
}

/** What is wrong with the plugin's own dependencies (not counting a loaded dependency that is itself degraded). */
function ownProblems(plugin: LoadedUnifiedPlugin, byName: Map<string, LoadedUnifiedPlugin>, external: ExternalLookup): string[] {
  const { name, depends, dependRanges } = plugin.manifest;
  const problems: string[] = [];
  for (const dependency of depends) {
    if (dependency === name) continue; // reported as a cycle
    const loaded = byName.get(dependency);
    const known = loaded ? undefined : external(dependency);
    if (!loaded && !known) problems.push(`missing dependency "${dependency}" (not installed; no plugin of that name is known)`);
    else if (known && !known.enabled) problems.push(`dependency "${dependency}" is off${known.why ? ` (${known.why})` : ''}`);
    else {
      const version = loaded ? loaded.manifest.version : known!.version;
      const range = dependRanges?.[dependency];
      if (range && !satisfies(version, range)) problems.push(`needs ${needText(dependency, dependRanges)}, but ${dependency} is ${version}`);
    }
  }
  return problems;
}

export function sortPluginsByDependencies(
  plugins: LoadedUnifiedPlugin[],
  options: PluginDependencyResolverOptions = {},
): LoadedUnifiedPlugin[] {
  const byName = new Map(plugins.map((plugin) => [plugin.manifest.name, plugin]));
  const external = options.external ?? currentExternalLookup();
  const sorted = order(plugins, byName);
  const cycles = findCycles(plugins, byName);
  for (const plugin of sorted) {
    if (plugin.refused) continue; // already degraded (an sdk it does not satisfy): that reason stays
    const { name, depends } = plugin.manifest;
    const reasons = [
      ...(cycles.has(name) ? [cycles.get(name)!] : []),
      ...ownProblems(plugin, byName, external),
      ...depends.flatMap((dependency) => {
        const loaded = byName.get(dependency);
        if (cycles.has(name) && cycles.has(dependency)) return []; // the loop is the reason, said once
        return loaded?.refused ? [`dependency "${dependency}" is degraded: ${reasonOf(loaded)}`] : [];
      }),
    ];
    if (!reasons.length) continue;
    plugin.refused = reasons.join('; ');
    options.warn?.(`[unified-plugin] ${plugin.dir}: ${plugin.refused}; it will not run`);
  }
  return sorted;
}

/**
 * A dependency that turned out degraded after the plugins were sorted (its database was not migrated, its init failed):
 * the sentence that degrades its dependents too, or undefined. The loader asks while it builds and while it initialises.
 */
export function degradedDependencyReason(plugin: LoadedUnifiedPlugin, statusOf: (name: string) => UnifiedPluginStatus | undefined): string | undefined {
  for (const dependency of plugin.manifest.depends) {
    const status = statusOf(dependency);
    if (status?.status === 'degraded') return `dependency "${dependency}" is degraded: ${status.error ?? 'degraded'}`;
  }
  return undefined;
}
