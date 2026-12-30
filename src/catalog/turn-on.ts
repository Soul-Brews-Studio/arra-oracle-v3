/**
 * Which plugins a change of the switch would start here, and does one of them bring code of its own? Read from the plugins' manifests and the
 * saved choices, before anything is saved: the plugin named, and every plugin that follows it (one that was only waiting for this one, or for a
 * page path another one gives free). Asked by the routes that switch a plugin (src/server/login-writes.ts loginPluginRefusal).
 */
import { catalogFor, readCatalog } from './catalog.ts';
import { forgetInstalledScan, installedPlugins } from './installed.ts';
import { savedChoices } from './state.ts';
import type { PluginSaved, PluginStateMap } from './types.ts';

/** The switch as the loader asks it (catalog.ts pluginSwitch), whatever the catalog says of its pages and dependencies. */
const switchedOnIn = (saved: PluginStateMap | null): Set<string> => new Set(installedPlugins().filter(({ def, manifestEnabled }) => saved && (saved[def.name]?.enabled ?? manifestEnabled)).map(({ def }) => def.name));

/**
 * The plugins with code of their own that `change` starts; `choice` null: what was saved for it is forgotten. A name that is not in the catalog
 * (its plugin.json is not there or cannot be read) counts as one with code.
 */
export function codeStartedBy(change: Array<{ name: string; choice: PluginSaved | null }>): string[] {
  forgetInstalledScan(); // a plugin.json that changed a moment ago is read as it is now
  const saved = savedChoices(), next: PluginStateMap = { ...(saved ?? {}) };
  for (const { name, choice } of change) { if (choice) next[name] = { ...next[name], ...choice }; else delete next[name]; }
  const before = new Map(readCatalog().map((plugin) => [plugin.name, plugin.enabled])), was = switchedOnIn(saved), will = switchedOnIn(next);
  const started = new Set(catalogFor(next).filter(({ name, enabled }) => enabled && !before.get(name)).map(({ name }) => name));
  for (const name of will) if (!was.has(name)) started.add(name);
  // One that is switched on and has a dependency in there was waiting for it, whatever else the catalog holds against it (a page path that is taken,
  // a plugin it extends that is off): the loader has rules of its own, so it counts as started.
  const installed = installedPlugins();
  for (let size = -1; size !== started.size;) {
    size = started.size;
    for (const { def } of installed) if (will.has(def.name) && def.depends?.some((name) => started.has(name))) started.add(def.name);
  }
  const code = new Set(installed.filter((plugin) => plugin.runsCode).map(({ def }) => def.name));
  const unread = change.filter(({ name, choice }) => choice?.enabled !== false && !before.has(name)).map(({ name }) => name);
  return [...new Set([...unread, ...[...started].filter((name) => code.has(name))])];
}

/** Settings of `config` that are free text: such a one may be the address of a service. A setting nobody declared counts too. */
export function textSettings(name: string, config: unknown): string[] {
  if (typeof config !== 'object' || config === null) return [];
  const fields = readCatalog().find((plugin) => plugin.name === name)?.config ?? {};
  return Object.keys(config).filter((key) => !Object.hasOwn(fields, key) || (fields[key].type === 'string' && !fields[key].enum));
}
