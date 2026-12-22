/**
 * The backup a `notes ... --apply` needs (#3456): a `data export` of the data dir in use. Its manifest says where and when it was
 * made and what its database file hashes to. Checked before the first change, and opened read only. `notes restore` asks the
 * same of the export it puts back, apart from its age and what it holds.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDryRunDb } from '../commands/vectors-dry-run.ts';
import { MANIFEST_FORMAT, readManifest, sha256File, type Manifest } from '../data/manifest.ts';
import { noteHashes, notesThatDiffer, sameLog } from './same-notes.ts';
import { bytes, hasJournal } from './side-files.ts';

const MAX_AGE_MS = 24 * 60 * 60 * 1000, CLOCK_SLACK_MS = 5 * 60 * 1000;
export const HOW = 'Make one with: bun run src/cli/index.ts data export <new dir> --from <data dir>, then give --backup <new dir>';

export interface BackupCheck {
  /** The export directory, or the database file in it. */
  backup: string;
  dbPath: string;
  live: Database;
  /** Counts what the command is about to delete or change. The backup must hold at least as much as the live database. */
  holds(sqlite: Database): number;
  /** A log column the command clears: every row the backup knows must be the same in the live log. */
  log?: { table: 'learn_log' | 'search_log'; column: string };
  /** Given the hash of every note of a good backup: what a delete may take (src/cli/notes/remove.ts). */
  kept?: (hashes: Map<string, bigint>) => void;
  now?: number;
}

const notesPerSpace = (sqlite: Database) =>
  JSON.stringify(sqlite.query('SELECT tenant_id AS space, COUNT(*) AS n FROM oracle_documents GROUP BY tenant_id ORDER BY tenant_id').all());

export interface GoodExport { file: string; manifest: Manifest; sha256: string }

/** The export of this data dir at `backup`, unaltered, or why it is none. No path in the message but the one the person typed. */
export function openExport(backup: string, dbPath: string): GoodExport | string {
  if (!fs.existsSync(backup)) return `backup not found: ${backup}`;
  const name = path.basename(dbPath);
  const dir = fs.statSync(backup).isDirectory() ? backup : path.basename(backup) === name ? path.dirname(backup) : null;
  const file = dir && path.join(dir, name);
  let manifest: Manifest | null = null;
  try { if (dir) manifest = readManifest(dir); } catch { /* no manifest, or not one */ }
  if (!file || !fs.existsSync(file) || manifest?.format !== MANIFEST_FORMAT) return `the backup is not a data export, so nothing says where it came from. ${HOW}`;
  const copy = fs.statSync(file), current = fs.statSync(dbPath, { throwIfNoEntry: false }); // none: a restore that was stopped
  if (current && copy.dev === current.dev && copy.ino === current.ino) return 'the backup is the live database itself';
  // An export made before `sourceReal` was recorded counts when the path it was given is the real one.
  if ((manifest.sourceReal ?? manifest.source) !== fs.realpathSync(path.dirname(path.resolve(dbPath)))) return `the backup was made from another data dir. ${HOW}`;
  // An export has no -wal or journal. One beside it was made later, and SQLite would read it as part of the backup.
  const sha256 = manifest.files?.find((entry) => entry.path === name && entry.kind === 'db')?.sha256;
  if (bytes(`${file}-wal`) > 0 || hasJournal(file) || !sha256 || sha256 !== sha256File(file)) return `the database in the backup is not the one its manifest describes. ${HOW}`;
  return { file, manifest, sha256 };
}

/** Null when the backup is good for this run, else why it is refused. */
export function refuseBackup({ backup, dbPath, live, holds, log, kept, now = Date.now() }: BackupCheck): string | null {
  const found = openExport(backup, dbPath);
  if (typeof found === 'string') return found;
  const age = now - Date.parse(found.manifest.createdAt);
  if (!(age <= MAX_AGE_MS && age >= -CLOCK_SLACK_MS)) return `the backup is more than 24 hours old, or its date cannot be read. ${HOW}`;

  let sqlite: Database | null = null;
  try {
    sqlite = openDryRunDb(found.file, os.tmpdir(), Database); // with no -wal file it is opened in place: no copy is made
    const sound = Object.values(sqlite.query('PRAGMA quick_check').get() as Record<string, unknown>)[0];
    if (sound !== 'ok') return 'the backup is damaged (quick_check failed)';
    if (notesPerSpace(sqlite) !== notesPerSpace(live)) return 'the backup does not hold the same number of notes per space as the database: take a new one';
    const hashes = noteHashes(sqlite);
    const differ = notesThatDiffer(live, hashes);
    if (differ > 0) return `a note was changed since the backup, or its text is not in it (${differ} note(s)): take a new one`;
    if (log && !sameLog(live, sqlite, log)) return `the backup does not hold the same ${log.table} rows: take a new one`;
    if (holds(sqlite) < holds(live)) return 'the backup does not hold everything this command would remove: take a new one';
    kept?.(hashes);
    return null;
  } catch {
    return 'the backup cannot be read as this database';
  } finally {
    sqlite?.close();
  }
}
