/**
 * Loud guard for the `.oracle` -> `.arra-oracle-v2` data-dir rename (#3041).
 *
 * A machine whose memory lives in the old `~/.oracle` boots against a fresh, empty
 * `~/.arra-oracle-v2`, and `/stats` happily answers `{"total":0}`. Nothing here moves data;
 * it only detects the mismatch so startup can say so.
 */
import fs from 'fs';
import path from 'path';
import { ORACLE_DB_FILE } from '../const.ts';

export const LEGACY_DATA_DIR_NAMES = ['.oracle'];
/** A legacy db smaller than this is an empty schema, not someone's memory. */
export const LEGACY_DB_MIN_BYTES = 1024 * 1024;

export interface LegacyDataDirFinding {
  legacyDir: string;
  legacyBytes: number;
  resolvedBytes: number;
}

function dbBytes(file: string): number {
  try { return fs.statSync(file).size; } catch { return 0; }
}

export function detectLegacyDataDir(opts: {
  home: string;
  resolvedDbPath: string;
  /** true when ORACLE_DATA_DIR / ORACLE_DB_PATH / DATABASE_URL was set: the user chose. */
  pinned: boolean;
  names?: string[];
  minBytes?: number;
}): LegacyDataDirFinding | null {
  if (opts.pinned) return null;
  const resolvedBytes = dbBytes(opts.resolvedDbPath);
  for (const name of opts.names ?? LEGACY_DATA_DIR_NAMES) {
    const legacyDir = path.join(opts.home, name);
    const legacyBytes = dbBytes(path.join(legacyDir, ORACLE_DB_FILE));
    if (legacyBytes >= (opts.minBytes ?? LEGACY_DB_MIN_BYTES) && legacyBytes > resolvedBytes) {
      return { legacyDir, legacyBytes, resolvedBytes };
    }
  }
  return null;
}

export function formatLegacyDataDirWarning(f: LegacyDataDirFinding, resolvedDir: string): string {
  const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)}MB`;
  return [
    `[boot] WARNING: this oracle is running on an EMPTY-looking data dir: ${resolvedDir} (db ${mb(f.resolvedBytes)}).`,
    `[boot] An older data dir holds more: ${f.legacyDir}/${ORACLE_DB_FILE} (${mb(f.legacyBytes)}). Nothing was moved.`,
    `[boot] If that is your memory: stop the server and either move/copy it into ${resolvedDir},`,
    `[boot] or pin it with ORACLE_DATA_DIR=${f.legacyDir}. Until then /api/stats and search will show an empty vault.`,
  ].join('\n');
}
