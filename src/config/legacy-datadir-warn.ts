import { DB_PATH, HOME_DIR, ORACLE_DATA_DIR } from '../config.ts';
import { detectLegacyDataDir, formatLegacyDataDirWarning } from './legacy-datadir.ts';

/** Boot warning: an older data dir exists and the resolved DB is not pinned by env. */
export function warnIfLegacyDataDir(): void {
  const pinned = !!(process.env.ORACLE_DATA_DIR?.trim() || process.env.ORACLE_DB_PATH?.trim() || process.env.DATABASE_URL?.trim());
  const finding = detectLegacyDataDir({ home: HOME_DIR, resolvedDbPath: DB_PATH, pinned });
  if (finding) console.error(formatLegacyDataDirWarning(finding, ORACLE_DATA_DIR));
}
