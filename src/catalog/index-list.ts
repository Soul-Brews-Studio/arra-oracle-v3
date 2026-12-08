/** What `GET /api/plugins/indexes` and the MCP list action answer: each source, where it came from, how it fared. No token, no tokenEnv. */
import { loadIndexes } from './available.ts';
import { readConfig } from './index-config.ts';
import { envListSet } from './index-sources.ts';

export interface IndexRow { name: string; url: string; source: 'env' | 'file' | 'default'; private: boolean; from: string; count: number; fetchedAt?: string }
export interface IndexListing { override: 'ORACLE_PLUGIN_INDEX' | null; includeDefault: boolean; indexes: IndexRow[]; warnings: string[] }

export async function listIndexes(): Promise<IndexListing> {
  const { results, warnings } = await loadIndexes();
  const read = readConfig();
  return {
    override: envListSet() ? 'ORACLE_PLUGIN_INDEX' : null,
    includeDefault: read.ok ? read.config.includeDefault : true,
    indexes: results.map((r): IndexRow => ({ name: r.name, url: r.url, source: r.origin, private: r.private, from: r.from, count: r.entries.length, ...(r.fetchedAt ? { fetchedAt: r.fetchedAt } : {}) })),
    warnings: [...warnings, ...results.flatMap((r) => r.warnings.map((w) => (results.length > 1 ? `[${r.name}] ${w}` : w)))],
  };
}
