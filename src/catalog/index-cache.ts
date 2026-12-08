/**
 * The plugin indexes' copies on disk: one map, `<oracle data dir>/plugin-index-cache.json`, keyed by the source URL
 * (without credentials or query). It holds entries only, never a header or a token. A file in the old single-index
 * shape is still read for its URL and replaced on the next write.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isRecord, parseIndexEntries, type IndexEntry } from './index-parse.ts';
import { indexDataDir, redactUrl } from './index-sources.ts';

export interface CacheCopy { fetchedAt: number; entries: IndexEntry[] }

export const indexCachePath = (): string => join(indexDataDir(), 'plugin-index-cache.json');

/** The redacted URL; when redaction changed it, a short hash keeps two URLs that differ only in the query apart. */
export function cacheKey(url: string): string {
  const shown = redactUrl(url);
  return shown === url ? url : `${shown}#${Bun.hash(url).toString(16)}`;
}

function readAll(): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(readFileSync(indexCachePath(), 'utf8'));
    if (isRecord(raw) && isRecord(raw.sources)) return raw.sources;
    if (isRecord(raw) && typeof raw.url === 'string') return { [raw.url]: raw };
  } catch { /* absent or unreadable: no cache */ }
  return {};
}

export function readCache(url: string): CacheCopy | null {
  const item = readAll()[cacheKey(url)];
  if (!isRecord(item) || typeof item.fetchedAt !== 'number') return null;
  const parsed = parseIndexEntries({ version: 1, plugins: item.entries });
  return parsed ? { fetchedAt: item.fetchedAt, entries: parsed.entries } : null;
}

export function writeCache(url: string, copy: CacheCopy): void {
  try {
    const path = indexCachePath();
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify({ version: 2, sources: { ...readAll(), [cacheKey(url)]: copy } }));
    renameSync(tmp, path);
  } catch { /* a cache that cannot be written only costs a fetch next time */ }
}
