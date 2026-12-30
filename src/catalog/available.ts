/**
 * Plugins that exist but are not installed (#3126). A static JSON file is the registry, and there may be several:
 *
 *   { "version": 1, "plugins": [{ "name", "repo": "owner/repo", "provides": [...], "description", "minArra" }] }
 *
 * Where the URLs come from is index-sources.ts: `ORACLE_PLUGIN_INDEX` (one URL, or a comma/space separated list),
 * else `<oracle data dir>/plugin-indexes.json`, else the public default (index.json in the
 * Soul-Brews-Studio/arra-plugins repo). Each source is fetched at most once an hour and kept
 * on disk under the oracle data dir (index-fetch.ts, index-cache.ts, index-load.ts); when its fetch fails the last good
 * copy answers, and when there is none that source is empty with a warning. One source failing never hides another's
 * entries, and nothing here throws to a caller.
 *
 * A private source (a `tokenEnv` in plugin-indexes.json) gets its token as a bearer header, to its own origin only (index-fetch.ts).
 * The index files can be managed over HTTP, MCP and the CLI (index-config.ts). Warnings carry `[name]` when there are several sources.
 *
 * Merge: sources in order; the first source to list a plugin name wins, and each row carries `index: <source name>`.
 * With ORACLE_PLUGIN_TOPIC_SEARCH=1, GitHub repos tagged `arra-plugin` / `arra-embedder` are merged after every static
 * index (topic-search.ts); the indexes win a name clash, a topic row carries `index: "topic"`, and the answer gains a
 * `topic` summary. Installed and built-in plugins are hidden. The answer also says, per index, how many entries it listed (`indexes`)
 * and how many distinct plugins were listed in all (`listed`), so "all installed" differs from "empty" and "down".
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
import { pluginIndexSources } from './index-sources.ts';
import { searchPluginTopics, topicSearchEnabled, TOPIC_INDEX, type TopicResult } from './topic-search.ts';

export { indexCachePath } from './index-cache.ts';
export { forgetIndexMemo, INDEX_TTL_MS, loadIndex, type IndexResult } from './index-load.ts';
export { parseIndexEntries, type IndexEntry } from './index-parse.ts';
export { DEFAULT_PLUGIN_INDEX, pluginIndexSources, type IndexSource } from './index-sources.ts';

/** `source` is what to hand to POST /api/plugins/install (the repo, owner/repo); `index` names the index that listed it. */
export interface AvailablePlugin extends IndexEntry { installed: false; source: string; index: string }
/** One index in the answer: `count` is the entries it listed, before the installed filter; `private` is true when the source has a tokenEnv (the answer never carries the variable's name or value). */
export interface IndexSummary { name: string; url: string; source: IndexResult['origin']; from: IndexResult['from']; fetchedAt?: string; count: number; private: boolean }
export interface AvailableAnswer {
  plugins: AvailablePlugin[];
  count: number;
  /** Distinct plugins the indexes listed (after `?index=`), before the installed, `provides` and `q` filters. */
  listed: number;
  warnings: string[];
  /** The first index, as before there were several. */
  index?: { url: string; from: IndexResult['from']; fetchedAt?: string };
  indexes: IndexSummary[];
  /** Only when ORACLE_PLUGIN_TOPIC_SEARCH=1: how the GitHub topic search fared and how many repos it found. */
  topic?: { from: TopicResult['from']; fetchedAt?: string; count: number };
}

/** Every source, loaded side by side; a failing one is empty with a warning and the rest are untouched. */
export async function loadIndexes(options: { now?: number } = {}): Promise<{ results: IndexResult[]; warnings: string[] }> {
  const { sources, warnings } = pluginIndexSources();
  return { results: await Promise.all(sources.map((source) => loadIndex(source, options))), warnings };
}

/** Index entries that are not installed (nor built in), each with `installed: false`, the `source` to install from and its `index`. */
export async function availablePlugins(filter: { provides?: string; q?: string; index?: string } = {}): Promise<AvailableAnswer> {
  const [{ results, warnings: sourceWarnings }, topic] = await Promise.all([loadIndexes(), searchPluginTopics()]);
  const have = new Set<string>(BUILTIN_PLUGINS.map((plugin) => plugin.name));
  const warnings = [...sourceWarnings, ...results.flatMap((r) => r.warnings.map((w) => (results.length > 1 ? `[${r.name}] ${w}` : w))), ...topic.warnings];
  try { for (const plugin of installedPlugins()) have.add(plugin.def.name); } catch (error) { warnings.push(`installed plugins not read: ${String(error)}`); }

  const merged = new Map<string, { entry: IndexEntry; index: string }>();
  for (const result of results) for (const entry of result.entries) if (!merged.has(entry.name)) merged.set(entry.name, { entry, index: result.name });
  const repos = new Set([...merged.values()].map(({ entry }) => entry.repo.toLowerCase()));
  for (const entry of topic.entries) {
    if (merged.has(entry.name) || repos.has(entry.repo.toLowerCase())) continue; // a static index already lists it: its entry wins
    merged.set(entry.name, { entry, index: TOPIC_INDEX });
    repos.add(entry.repo.toLowerCase());
  }
  const wanted = filter.index?.trim();
  if (wanted && !results.some((r) => r.name === wanted) && !(wanted === TOPIC_INDEX && topicSearchEnabled())) warnings.push(`no plugin index is named "${wanted}"`);
  const listed = [...merged.values()].filter((item) => !wanted || item.index === wanted);

  const q = filter.q?.trim().toLowerCase();
  const plugins = listed
    .filter(({ entry }) => !have.has(entry.name) && providesMatch(entry.provides, filter.provides))
    .filter(({ entry }) => !q || `${entry.name} ${entry.description} ${entry.provides.join(' ')}`.toLowerCase().includes(q))
    .map(({ entry, index }): AvailablePlugin => ({ ...entry, installed: false, source: entry.repo, index }));
  const indexes = results.map((r): IndexSummary => ({ name: r.name, url: r.url, source: r.origin, from: r.from, ...(r.fetchedAt ? { fetchedAt: r.fetchedAt } : {}), count: r.entries.length, private: r.private }));
  const first = results[0];
  return {
    plugins, count: plugins.length, listed: listed.length, warnings, indexes,
    ...(topicSearchEnabled() ? { topic: { from: topic.from, ...(topic.fetchedAt ? { fetchedAt: topic.fetchedAt } : {}), count: topic.entries.length } } : {}),
    ...(first ? { index: { url: first.url, from: first.from, ...(first.fetchedAt ? { fetchedAt: first.fetchedAt } : {}) } } : {}),
  };
}
