/**
 * Is a loaded plugin on right now? The loaded set (unified-loader.ts) is a picture from the last load, and only a reload
 * renews it. A switch that does not reload this process (the MCP tool inside the server, another process on the same
 * database, PATCH /api/plugins/:name/state) or whose reload is still running left the plugin answering. So everything that
 * reaches a plugin asks here, on every call: plugin.json as it is on disk now, then the saved choice (unifiedPluginOn).
 *
 * A plugin whose folder is gone or whose plugin.json cannot be read is off: a reload would not load it either.
 */
import { join } from 'node:path';
import { readManifestJson } from './manifest-file.ts';
import { currentExternalLookup } from './dependency-external.ts';
import { unifiedPluginOn, type LoadedUnifiedPlugin } from './unified-discovery.ts';

type Find = (name: string) => LoadedUnifiedPlugin | undefined;

/** The plugin's own switch, not counting what it depends on. */
export function switchedOn(plugin: LoadedUnifiedPlugin): boolean {
  const { name } = plugin.manifest;
  try {
    const now = readManifestJson(join(plugin.dir, 'plugin.json')) as { name?: unknown; enabled?: unknown } | null;
    return now?.name === name && unifiedPluginOn(name, now.enabled !== false);
  } catch { return false; }
}

/** On, and so is everything it needs: a plugin without its dependency is off too (#3162). */
export function pluginOnNow(name: string, find: Find, asked = new Set<string>()): boolean {
  const plugin = find(name);
  if (!plugin || !switchedOn(plugin)) return false;
  asked.add(name);
  return plugin.manifest.depends.every((needed) => asked.has(needed)
    || (find(needed) ? pluginOnNow(needed, find, asked) : currentExternalLookup()(needed)?.enabled !== false));
}
