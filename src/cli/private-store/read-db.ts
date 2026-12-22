/**
 * The database for a dry run (#3436): read where it is, and read only. No copy is made: a copy would hold every space's text,
 * and a killed run would leave it behind. With nothing in the -wal the file is opened as unchanging, which writes nothing.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { withBusyTimeout } from '@/db/busy-timeout.ts';

export function openReadOnly(dbPath: string, Sqlite: typeof Database): Database {
  const wal = fs.statSync(`${dbPath}-wal`, { throwIfNoEntry: false });
  if (wal && wal.size > 0) return withBusyTimeout(new Sqlite(dbPath, { readonly: true }));
  const uri = encodeURI(path.resolve(dbPath)).replace(/[?#]/g, (c) => encodeURIComponent(c));
  return new Sqlite(`file:${uri}?immutable=1`, { readonly: true });
}
