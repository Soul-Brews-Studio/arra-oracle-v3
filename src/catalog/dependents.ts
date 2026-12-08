/**
 * Who needs a plugin (#3162). Switching a plugin off or uninstalling it degrades every plugin that lists it in `depends`
 * and is on, so both are refused unless `force`, and the refusal names those plugins. Pure: callers pass the catalog.
 */
export interface DependentView { name: string; depends?: string[]; enabled: boolean }

/** The plugins that are on and list `name` in `depends`. */
export const enabledDependents = (name: string, list: DependentView[]): string[] =>
  list.filter((plugin) => plugin.name !== name && plugin.enabled && (plugin.depends ?? []).includes(name)).map((plugin) => plugin.name);

export type Needed = { ok: false; status: 409; error: string; dependents: string[] };

/** The refusal for taking `name` away (`what`: "turning it off", "uninstalling it"), or null when nobody on needs it or `force` is true. */
export function neededBy(name: string, list: DependentView[], what: string, force: unknown): Needed | null {
  const dependents = force === true ? [] : enabledDependents(name, list);
  return dependents.length
    ? { ok: false, status: 409, dependents, error: `${name} is needed by ${dependents.join(', ')}: ${what} would degrade ${dependents.length === 1 ? 'it' : 'them'} (send force: true to do it anyway)` }
    : null;
}
