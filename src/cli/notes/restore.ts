/**
 * `notes restore --from <export dir>` (#3456): the way back from a removal. It takes the whole database, every space, back to
 * the time of the export, so it first says what was written since. Dry run by default. The present files are kept
 * (restore-files.ts), and a run that was stopped at any step is finished by running it again.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { openDryRunDb } from '../commands/vectors-dry-run.ts';
import { sha256File } from '../data/manifest.ts';
import { openExport, type GoodExport } from './backup-check.ts';
import { changedSince } from './changed-since.ts';
import { printCounts, type Log, type TableCount } from './counts.ts';
import { openElsewhere, swapIn } from './restore-files.ts';
import { bytes, hasJournal, SIDES } from './side-files.ts';

export interface RestoreInput {
  from: string; apply: boolean; dbPath: string; scratch: string; log: Log;
  step: (name: string) => void;
  refuse: (why: string) => number;
  /** The "finished" line of a run that had nothing to do. */
  noted: (result: string) => void;
  /** The two audit lines around the change (src/cli/commands/notes.ts). */
  recorded: (before: TableCount[], work: () => Promise<string>) => Promise<number>;
}

const sound = (sqlite: Database) => Object.values(sqlite.query('PRAGMA integrity_check').get() as Record<string, unknown>)[0] === 'ok';

/** Null when the file is a database of notes that passes SQLite's own check. */
function unsound(file: string, scratch: string): string | null {
  let sqlite: Database | null = null;
  try {
    sqlite = openDryRunDb(file, scratch, Database);
    sqlite.query('SELECT COUNT(*) FROM oracle_documents').get();
    return sound(sqlite) ? null : 'the backup is damaged (integrity_check failed)';
  } catch { return 'the backup cannot be read as this database'; } finally { sqlite?.close(); }
}

/** Tells what a restore would change. Returns the rows it would take out, for the audit line; a count it cannot make is said, never 0. */
function tellChanges({ dbPath, scratch, log }: RestoreInput, good: GoodExport): TableCount[] {
  log('a restore takes EVERY space back to the time of the backup, not only the notes that were removed');
  if (!fs.existsSync(dbPath)) { log('there is no database at this path at present'); return []; }
  let now: Database | null = null, old: Database | null = null;
  try {
    now = openDryRunDb(dbPath, scratch, Database);
    old = openDryRunDb(good.file, scratch, Database);
    const { only, back } = changedSince(now, old);
    printCounts('rows the database has now and the backup does not (written or changed since: a restore takes them out):', only, log);
    printCounts('rows the backup has and the database does not (removed or changed since: a restore brings them back):', back, log);
    return only;
  } catch (error) {
    log(`what was written since the backup cannot be counted: the database cannot be read (${(error as { code?: string }).code ?? 'error'}).`);
    log('its files are kept as they are by --apply');
    return [];
  } finally { now?.close(); old?.close(); }
}

/** After the swap: SQLite's check, and the row counts the export recorded. */
function checkRestored({ dbPath, scratch, log }: RestoreInput, good: GoodExport): string {
  const sqlite = openDryRunDb(dbPath, scratch, Database);
  try {
    if (!sound(sqlite)) return 'failed: integrity_check';
    for (const [table, rows] of Object.entries(good.manifest.files.find((file) => file.path === path.basename(dbPath))?.rows ?? {})) {
      if (rows < 0) continue;
      const got = (sqlite.query(`SELECT COUNT(*) AS n FROM "${table.replaceAll('"', '""')}"`).get() as { n: number }).n;
      if (got !== rows) return `failed: ${table} holds ${got} rows, the backup recorded ${rows}`;
    }
    log('restored: integrity_check ok, and every table holds the rows the backup recorded');
    return 'done';
  } finally { sqlite.close(); }
}

export async function restoreBackup(input: RestoreInput): Promise<number> {
  const { apply, dbPath, log, refuse, step } = input;
  const good = openExport(path.resolve(input.from), dbPath);
  if (typeof good === 'string') return refuse(good);
  if (fs.lstatSync(dbPath, { throwIfNoEntry: false })?.isSymbolicLink()) return refuse('the database is a link: restore the file it points to by setting --data-dir to its folder');
  const bad = unsound(good.file, input.scratch);
  if (bad) return refuse(bad);
  const hours = (Date.now() - Date.parse(good.manifest.createdAt)) / 3_600_000;
  log(`backup made ${good.manifest.createdAt}${Number.isFinite(hours) ? `, ${hours.toFixed(1)} hour(s) ago` : ''}; it passes integrity_check`);

  if (bytes(`${dbPath}-wal`) === 0 && !hasJournal(dbPath) && fs.existsSync(dbPath) && sha256File(dbPath) === good.sha256) {
    log('already in place: the database is this backup, byte for byte');
    if (apply) { fs.rmSync(`${dbPath}.restoring`, { force: true }); input.noted('already in place'); }
    return 0;
  }
  const taken = tellChanges(input, good);
  const present = ['', ...SIDES].filter((side) => fs.existsSync(dbPath + side)).map((side) => path.basename(dbPath) + side);
  log(`--apply keeps what is there now (${present.join(', ') || 'nothing'}) in a new before-restore folder; nothing is deleted`);
  if (!apply) { log(`dry run: nothing changed. Stop the server, then re-run with --data-dir ${path.dirname(dbPath)} --apply.`); return 0; }

  const need = fs.statSync(good.file).size, disk = fs.statfsSync(path.dirname(dbPath));
  if (disk.bavail * disk.bsize < need) return refuse('not enough free disk for a copy of the backup');
  if (openElsewhere(dbPath)) return refuse('another process has the database open. Stop the server first.');
  return input.recorded(taken, async () => {
    let aside: string | null;
    try { aside = swapIn({ dbPath, backupFile: good.file, sha256: good.sha256, step }); } catch (error) {
      // These messages are about files; they never quote the database.
      log(`the restore stopped: ${(error as Error).message}`);
      log('do not start the server: run the same command again. Every file that was there is kept');
      throw error;
    }
    if (aside) log(`the files that were there are in ${aside}: they hold everything written since the backup. Delete the folder only when you no longer need that`);
    const result = checkRestored(input, good);
    if (result === 'done') {
      log('start the server now. If a vector index run happened since the backup, bring the vector store in line (docs/removing-notes.md, Undo)');
    }
    return result;
  });
}
