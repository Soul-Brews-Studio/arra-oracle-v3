/**
 * The one place that decides where the data dir is (#3353).
 *
 * Pure: reads nothing from disk and writes nothing. In particular it does NOT look at whether ~/.arra-oracle-v3
 * exists, so creating that dir can never move a running server. v2 stays the default until Nat says otherwise.
 */
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ORACLE_DATA_DIR_NAME, ORACLE_DATA_DIR_NAME_V3 } from '../const.ts';

export interface DataDirInput {
  env: Record<string, string | undefined>;
  home: string;
}
export interface DataDir { dir: string; source: 'env' | 'v2-default' }

/** ORACLE_DATA_DIR (trimmed) first, else <home>/.arra-oracle-v2. */
export function resolveDataDir({ env, home }: DataDirInput): DataDir {
  const fromEnv = env.ORACLE_DATA_DIR?.trim();
  if (fromEnv) return { dir: fromEnv, source: 'env' };
  return { dir: path.join(home, ORACLE_DATA_DIR_NAME), source: 'v2-default' };
}

/** DATABASE_URL as a file path: a file:, sqlite: or sqlite3: URL, or a plain path. Empty when it is not set. */
export function pathFromDatabaseUrl(value?: string): string {
  const text = value?.trim() ?? '';
  try {
    const url = new URL(text);
    if (url.protocol === 'file:') return fileURLToPath(url);
    if (url.protocol === 'sqlite:' || url.protocol === 'sqlite3:') return decodeURIComponent(url.pathname || url.host);
  } catch { /* a plain path */ }
  return text;
}

/** Both live names, v2 then v3. */
export const liveDataDirNames = (): string[] => [ORACLE_DATA_DIR_NAME, ORACLE_DATA_DIR_NAME_V3];

/** Both live dirs under the real home (passwd entry, not $HOME), for guards that protect them. */
export const realLiveDataDirs = (): string[] => liveDataDirNames().map((n) => path.join(os.userInfo().homedir, n));
