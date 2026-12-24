/**
 * The maw plugin ships on its own, so it cannot import src/. This is a small copy of src/config/data-dir.ts
 * resolveDataDir (#3353): ORACLE_DATA_DIR first, else <home>/.arra-oracle-v2. Keep the two in step.
 */
import { join } from 'node:path';

export function dataDirOf(env: Record<string, string | undefined>, home: string): string {
  return env.ORACLE_DATA_DIR?.trim() || join(home, '.arra-oracle-v2');
}
