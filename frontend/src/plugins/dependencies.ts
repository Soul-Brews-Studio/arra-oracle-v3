/**
 * What a plugin needs and who needs it, as the Studio draws them (#3164). The server works all of it out
 * (src/catalog/resolve.ts, src/catalog/install-plan.ts) and sends names: `depends` and `dependRanges` on a catalog entry
 * and on an Available row, `dependents` on a catalog entry. Here each name is only looked up in the catalog the page
 * already holds, to say where it stands. Pure: no fetch, no React.
 */

/** present: there and on. off: there but off. missing: no plugin of that name, built in or installed. */
export type NeedState = 'present' | 'off' | 'missing';

/** `state` is left out while the catalog is not known yet: nothing is claimed about a plugin nobody looked up. */
export interface Need { name: string; range?: string; state?: NeedState }
export interface Dependent { name: string; enabled: boolean }

/** The catalog by name (useCatalog), or null until the server answered. */
export type Known = ReadonlyMap<string, { enabled: boolean }> | null | undefined;

interface Needing { depends?: string[]; dependRanges?: Record<string, string> }
interface Listed extends Needing { name: string }

/** Each plugin `plugin` depends on, in the order it wrote them, with the range written for it (none = any version). */
export function needsOf(plugin: Needing, catalog: Known): Need[] {
  return (plugin.depends ?? []).map((name) => {
    const range = plugin.dependRanges?.[name];
    const found = catalog?.get(name);
    const state: NeedState = !found ? 'missing' : found.enabled ? 'present' : 'off';
    return { name, ...(range ? { range } : {}), ...(catalog ? { state } : {}) };
  });
}

/** The plugins that list this one in `depends`, the ones that are on first: those are the ones a switch-off stops. */
export function neededByOf(plugin: { dependents?: string[] }, catalog: Known): Dependent[] {
  const list = (plugin.dependents ?? []).map((name) => ({ name, enabled: catalog?.get(name)?.enabled === true }));
  return [...list.filter((dependent) => dependent.enabled), ...list.filter((dependent) => !dependent.enabled)];
}

/** What an install does besides the plugin itself. `unlisted` is not empty: the server refuses the whole install. */
export interface InstallPlan { adds: string[]; unlisted: string[] }

/**
 * What installing `plugin` brings, read from the index rows. `adds`: what it needs that is not here yet and an index
 * lists, then what those need in turn, dependencies first (the order of the install answer's `added`). `unlisted`: what
 * is not here and no index lists; the server installs all or nothing, so one of these refuses the install
 * (src/catalog/install-plan.ts). The rows are pointers: the server reads each repo's own plugin.json when it installs,
 * and its answer is what happened.
 */
export function installPlan(plugin: Listed, listed: Listed[], catalog: Known): InstallPlan {
  const plan: InstallPlan = { adds: [], unlisted: [] };
  if (!catalog) return plan;
  const byName = new Map(listed.map((item) => [item.name, item]));
  const seen = new Set([plugin.name]);
  const walk = (item: Listed) => {
    for (const name of item.depends ?? []) {
      if (seen.has(name) || catalog.has(name)) continue;
      seen.add(name);
      const next = byName.get(name);
      if (!next) { plan.unlisted.push(name); continue; }
      walk(next);
      plan.adds.push(name);
    }
  };
  walk(plugin);
  return plan;
}
