/**
 * Plugins that exist but are not installed (#3126). One static JSON file is the registry:
 *
 *   { "version": 1, "plugins": [{ "name", "repo": "owner/repo", "provides": [...], "description", "minArra" }] }
 *
 * Its URL is `ORACLE_PLUGIN_INDEX` (default: a raw file in the Soul-Brews-Studio/arra-plugins repo, which may not
 * exist yet). It is fetched at most once an hour and kept on disk under the oracle data dir; when the fetch fails the
 * last good copy answers, and when there is none the list is empty with a warning. Nothing here throws to a caller.
 *
 * An index entry is a pointer, never a manifest: only name, repo, provides, description and minArra are read, each
 * checked, and nothing is installed or run. Installing still goes through src/catalog/install.ts, which clones the repo
 * and validates its own plugin.json.
 */
import { providesMatch } from '../plugins/provides.ts';
import { BUILTIN_PLUGINS } from './builtin.ts';
import { installedPlugins } from './installed.ts';
import { loadIndex, type IndexResult } from './index-load.ts';
import type { IndexEntry } from './index-parse.ts';

export { indexCachePath } from './index-cache.ts';
export { forgetIndexMemo, INDEX_TTL_MS, loadIndex, type IndexResult } from './index-load.ts';
export { parseIndexEntries, type IndexEntry } from './index-parse.ts';
export { DEFAULT_PLUGIN_INDEX, indexUrl } from './index-sources.ts';

/** `source` is what to hand to POST /api/plugins/install (the repo, owner/repo). */
export interface AvailablePlugin extends IndexEntry { installed: false; source: string }

export interface AvailableAnswer { plugins: AvailablePlugin[]; count: number; warnings: string[]; index: { url: string; from: IndexResult['from']; fetchedAt?: string } }

/** Index entries that are not installed (nor built in), each with `installed: false` and the `source` to install from. */
export async function availablePlugins(filter: { provides?: string; q?: string } = {}): Promise<AvailableAnswer> {
  const result = await loadIndex();
  const have = new Set<string>(BUILTIN_PLUGINS.map((plugin) => plugin.name));
  const warnings = [...result.warnings];
  try { for (const plugin of installedPlugins()) have.add(plugin.def.name); } catch (error) { warnings.push(`installed plugins not read: ${String(error)}`); }
  const q = filter.q?.trim().toLowerCase();
  const plugins = result.entries
    .filter((entry) => !have.has(entry.name) && providesMatch(entry.provides, filter.provides))
    .filter((entry) => !q || `${entry.name} ${entry.description} ${entry.provides.join(' ')}`.toLowerCase().includes(q))
    .map((entry): AvailablePlugin => ({ ...entry, installed: false, source: entry.repo }));
  return { plugins, count: plugins.length, warnings, index: { url: result.url, from: result.from, ...(result.fetchedAt ? { fetchedAt: result.fetchedAt } : {}) } };
}
