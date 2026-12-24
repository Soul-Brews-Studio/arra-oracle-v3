import type { Database } from 'bun:sqlite';
import { ghqFindLocal } from './ghq.ts';

/** The vault repo of this database, when it is set and here. Asked of the open handle: a second one could not open the file. */
export function vaultOf(sqlite: Database): string | null {
  const row = sqlite.query("SELECT value FROM settings WHERE key = 'vault_repo'").get() as { value: string | null } | null;
  if (!row?.value) return null;
  try { return ghqFindLocal(row.value); } catch { return null; }
}
