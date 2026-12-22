/**
 * The backup a `notes ... --apply` needs (#3456). It is opened read only and checked before the first delete: another file than
 * the live database, less than a day old, sound (quick_check), the same notes per space, and it holds what is about to go.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDryRunDb } from '../commands/vectors-dry-run.ts';

const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface BackupCheck {
  backup: string;
  dbPath: string;
  live: Database;
  /** Counts what the command is about to delete or change. The backup must hold at least as much as the live database. */
  holds(sqlite: Database): number;
  now?: number;
}

const notesPerSpace = (sqlite: Database) =>
  JSON.stringify(sqlite.query('SELECT tenant_id AS space, COUNT(*) AS n FROM oracle_documents GROUP BY tenant_id ORDER BY tenant_id').all());

/** Null when the backup is good, else why it is refused. */
export function refuseBackup({ backup, dbPath, live, holds, now = Date.now() }: BackupCheck): string | null {
  if (!fs.existsSync(backup) || !fs.statSync(backup).isFile()) return `backup not found: ${backup}`;
  const file = fs.statSync(backup), current = fs.statSync(dbPath);
  if (file.dev === current.dev && file.ino === current.ino) return 'the backup is the live database itself';
  if (now - file.mtimeMs > MAX_AGE_MS) return 'the backup is more than 24 hours old: take a new one';
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-notes-backup-'));
  let sqlite: Database | null = null;
  try {
    sqlite = openDryRunDb(backup, scratch, Database);
    const sound = Object.values(sqlite.query('PRAGMA quick_check').get() as Record<string, unknown>)[0];
    if (sound !== 'ok') return 'the backup is damaged (quick_check failed)';
    if (notesPerSpace(sqlite) !== notesPerSpace(live)) return 'the backup does not hold the same number of notes per space as the database: take a new one';
    if (holds(sqlite) < holds(live)) return 'the backup does not hold everything this command would remove: take a new one';
    return null;
  } catch (error) {
    return `the backup cannot be read as this database (${error instanceof Error ? error.message : String(error)})`;
  } finally {
    sqlite?.close();
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
