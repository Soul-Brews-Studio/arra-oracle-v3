/** The plugin index's copy on disk, `<oracle data dir>/plugin-index-cache.json`; it holds entries only, never a header or a token. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { ORACLE_DATA_DIR_NAME } from '../const.ts';
import { isRecord, parseIndexEntries, type IndexEntry } from './index-parse.ts';

export interface CacheFile { url: string; fetchedAt: number; entries: IndexEntry[] }

export function indexCachePath(): string {
  return join(process.env.ORACLE_DATA_DIR?.trim() || join(homedir(), ORACLE_DATA_DIR_NAME), 'plugin-index-cache.json');
}

export function readCache(url: string): CacheFile | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(indexCachePath(), 'utf8'));
    if (!isRecord(raw) || raw.url !== url || typeof raw.fetchedAt !== 'number') return null;
    const parsed = parseIndexEntries({ version: 1, plugins: raw.entries });
    return parsed ? { url, fetchedAt: raw.fetchedAt, entries: parsed.entries } : null;
  } catch { return null; }
}

export function writeCache(file: CacheFile): void {
  try {
    const path = indexCachePath();
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(file));
    renameSync(tmp, path);
  } catch { /* a cache that cannot be written only costs a fetch next time */ }
}
