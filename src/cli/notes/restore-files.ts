/**
 * The file steps of `notes restore` (#3456). Nothing is deleted: the database and its side files are first given a second name
 * in a new `before-restore-` folder, and only then lose their old one. So a kill after any step leaves every byte somewhere, and
 * running the command again finishes it. oracle.db is named there last: a folder that has it is complete.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { sha256File } from '../data/manifest.ts';
import { SIDES } from './side-files.ts';

const there = (file: string) => fs.lstatSync(file, { throwIfNoEntry: false }) !== undefined;

function flush(target: string): void {
  const fd = fs.openSync(target, 'r');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

/**
 * True when another process has the database open: a server in WAL mode holds a lock on the file for as long as it runs. Asked
 * through a second name of the same file, so that SQLite finds no journal and no -wal beside it and changes nothing.
 */
export function openElsewhere(dbPath: string): boolean {
  if (!there(dbPath)) return false;
  const probe = path.join(path.dirname(dbPath), 'restore-probe.db');
  const drop = () => { for (const side of ['', ...SIDES]) fs.rmSync(`${probe}${side}`, { force: true }); };
  drop();
  fs.linkSync(dbPath, probe);
  let sqlite: Database | null = null;
  try {
    sqlite = new Database(probe, { readwrite: true });
    sqlite.run('PRAGMA busy_timeout = 0');
    sqlite.run('PRAGMA locking_mode = EXCLUSIVE');
    sqlite.run('BEGIN EXCLUSIVE'); sqlite.run('COMMIT');
    return false;
  } catch (error) {
    return String((error as { code?: string }).code).startsWith('SQLITE_BUSY'); // a file SQLite cannot read holds no server
  } finally {
    sqlite?.close(true);
    drop();
  }
}

export interface Swap { dbPath: string; backupFile: string; sha256: string; step: (name: string) => void }

/** Put a copy of the backup where the database is. Returns the folder the present files were moved to, or null when there were none. */
export function swapIn({ dbPath, backupFile, sha256, step }: Swap): string | null {
  const dir = path.dirname(dbPath), name = path.basename(dbPath), staged = `${dbPath}.restoring`;
  fs.rmSync(staged, { force: true }); // our own copy of a run that was stopped; it may be a second name of the database, so it is not written over
  fs.copyFileSync(backupFile, staged, fs.constants.COPYFILE_EXCL);
  const mode = fs.statSync(dbPath, { throwIfNoEntry: false })?.mode;
  fs.chmodSync(staged, mode === undefined ? 0o600 : mode & 0o777);
  if (sha256File(staged) !== sha256) throw new Error('the copy of the backup does not match it');
  flush(staged);
  step('the backup was copied beside the database');

  const present = [...SIDES, ''].filter((side) => there(dbPath + side));
  let aside: string | null = null;
  if (present.length > 0) {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '');
    aside = fs.mkdtempSync(path.join(dir, `before-restore-${stamp}-`));
    for (const side of present) { fs.linkSync(dbPath + side, path.join(aside, name + side)); step(`${name}${side} was kept`); }
    flush(aside); flush(dir);
  }
  // The database first: a server started now would make a new one, and take the old side files for its own.
  for (const side of ['', ...SIDES]) {
    if (!present.includes(side)) continue;
    fs.unlinkSync(dbPath + side);
    step(`${name}${side} was moved`);
  }
  if (['', ...SIDES].some((side) => there(dbPath + side))) throw new Error('another process wrote a database here meanwhile: stop it and run again');
  fs.linkSync(staged, dbPath); // fails when the name is taken: nothing is ever written over
  step('the backup was put in place');
  fs.unlinkSync(staged);
  flush(dir);
  step('the restore was finished');
  return aside;
}
