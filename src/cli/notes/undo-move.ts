/**
 * `notes undo-move --backup <dir>`: the state from before a move. The backup is checked whole first. Then the files go back
 * under their old names, and last the database. From before the first change until the new one is in its place nobody can open the
 * old one, and it is replaced in one step: a database is there at every moment. No old `-wal` stays beside the new one: it would be
 * replayed into it and damage it. The new one is held too, until every program that waits for the old one has got its error: SQLite finds the
 * `-wal` by its name, so one that works on the new one meanwhile would lend its own to the old one. Nothing is deleted: what is replaced goes into `<backup>/replaced-<time>/`, and the copies in the
 * private folders stay, because one may have been edited since. A run that was killed is run again. It needs no database, and a damaged
 * one is a reason for it: that one cannot be held, and goes aside as it is.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { lookInto } from '@/cli/commands/vectors-dry-run.ts';
import { integrityCheck } from '@/cli/data/copy-db.ts';
import { dropListOfOthers } from '@/indexer/closed-notes.ts';
import { LIST, type BackupList, type Saved } from './backup.ts';
import { IN_USE, letGo, openAlone, openToReplace } from './hold-db.ts';
import { journalLengths, readJournal, synced, syncedDir, type Entry } from './journal.ts';
import { sha256File } from './private-files.ts';
import { namesFile } from './traces.ts';

export interface UndoOptions { root: string; dbPath: string; backup: string; vaultDir?: string; apply: boolean; /** Tests stop the run here. */ onStep?: (step: 'files' | 'aside' | 'db' | 'placed') => void }
/** A program that waits for a lock asks again after 100 ms at most: this is enough for each to have had its turn. */
const TURN_MS = 500;
export interface UndoResult { files: number; lists: number; replaced?: string; /** Why nobody could be asked whether a program has the old database open. */ unasked?: string }

export function readBackup(backup: string): BackupList {
  let list: BackupList;
  try { list = JSON.parse(fs.readFileSync(path.join(backup, LIST), 'utf-8')) as BackupList; } catch { throw new Error(`No finished backup of a move there (${LIST} is missing or cannot be read): nothing was changed`); }
  const wrong = [{ at: 'oracle.db', sha256: list.db }, ...list.files, ...list.lists].filter(({ at, sha256 }) => { try { return sha256File(path.join(backup, at)) !== sha256; } catch { return true; } });
  if (wrong.length) throw new Error(`${wrong.length} file(s) of the backup are missing or not as they were saved: nothing was changed`);
  const check = integrityCheck(path.join(backup, 'oracle.db'));
  if (check !== 'ok') throw new Error(`The database in the backup does not pass its check (${check}): nothing was changed`);
  return list;
}

const targetOf = (o: UndoOptions, saved: Pick<Saved, 'base' | 'from'>) => path.resolve(saved.base ? o.vaultDir ?? saved.base : o.root, saved.from);

const ORDER = 'nothing was changed. Several moves are undone one by one, the newest first, each with its own backup';
/**
 * Is this the backup of the last move that is still in place? A later one took files that this backup does not have. Those its database names by their old names
 * would be notes without a file, those it does not know files without a note. An earlier one that was undone already put files back that this database names in the private folder.
 */
function inOrder(o: UndoOptions, list: BackupList): void {
  const saved = new Set(list.files.map((file) => targetOf(o, file)));
  const others = (known: Record<string, number>) => Object.keys(journalLengths(o.root)).flatMap((space) => readJournal(o.root, space, known[space])).filter((entry) => !saved.has(targetOf(o, entry)));
  const db = new Database(path.join(o.backup, 'oracle.db'), { readonly: true });
  try {
    const there = (entry: Entry) => fs.existsSync(targetOf(o, entry)), moved = (entry: Entry) => namesFile(db, entry.to);
    const names = (entries: Entry[]) => entries.map((entry) => `  ${targetOf(o, entry)}`).join('\n');
    const since = others(list.journal ?? {}).filter((entry) => !there(entry) && !moved(entry)), placed = new Set(inPlace(o, since));
    const later = since.filter((entry) => placed.has(entry) || namesFile(db, entry.from)); // what an earlier one took was put back, and may be gone by hand since
    if (later.length) throw new Error(`A later move is still in place: it took ${later.length} file(s), and this backup does not have them. So ${ORDER}. If that move is undone, and you took them away yourself since, put them back first:\n${names(later)}`);
    const earlier = others({}).filter((entry) => there(entry) && moved(entry) && sha256File(targetOf(o, entry)) === entry.sha256);
    if (earlier.length) throw new Error(`${earlier.length} file(s) an earlier move took away lie in the shared folder again: that move was undone before this one, or old copies came back. So ${ORDER}. If they are old copies, take them away first:\n${names(earlier)}`);
  } finally { db.close(); }
}

/** The ones the present database has in the private folder. When nobody can read it: the ones that lie there. */
function inPlace(o: UndoOptions, entries: Entry[]): Entry[] {
  if (!entries.length) return [];
  try { return lookInto(o.dbPath, (now) => entries.filter((entry) => namesFile(now, entry.to))); } catch { return entries.filter((entry) => fs.existsSync(path.join(o.root, entry.to))); }
}

export function undoMove(o: UndoOptions): UndoResult {
  const list = readBackup(o.backup);
  const target = (saved: Saved) => targetOf(o, saved);
  const back = list.files.filter((saved) => !fs.existsSync(target(saved)));
  const other = list.files.filter((saved) => fs.existsSync(target(saved)) && sha256File(target(saved)) !== saved.sha256);
  if (other.length) throw new Error(`${other.length} old name(s) have a new file with other words now: nothing was changed. Move these files away first:\n${other.map((saved) => `  ${target(saved)}`).join('\n')}`);
  const lost = list.files.find((saved) => saved.base && !fs.existsSync(o.vaultDir ?? saved.base));
  if (lost) throw new Error(`The vault repo these files came from is not there (${lost.base}): name it with --vault-dir. Nothing was changed`);
  inOrder(o, list);
  const result: UndoResult = { files: back.length, lists: list.lists.length };
  if (!o.apply) return result;

  let held: Database | null = null;
  if (fs.existsSync(o.dbPath)) try { held = openToReplace(o.dbPath); } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    if (why === IN_USE) throw error;
    result.unasked = why;
  }
  const replaced = path.join(o.backup, `replaced-${new Date().toISOString().replace(/[:.]/g, '')}`), after: Array<() => void> = [];
  try { putBack(o, list, back, replaced, after); } finally { if (held) letGo(held); for (const step of after) step(); }
  return { ...result, replaced };
}

/** `after`: is filled with what is to be done once the old database is let go, also when a step here fails. */
function putBack(o: UndoOptions, list: BackupList, back: Saved[], replaced: string, after: Array<() => void>): void {
  const target = (saved: Saved) => targetOf(o, saved);
  fs.mkdirSync(replaced, { recursive: true });
  for (const saved of back) put(path.join(o.backup, saved.at), target(saved), saved);
  for (const saved of list.lists) {
    const to = target(saved);
    if (fs.existsSync(to)) { const old = path.join(replaced, saved.from); fs.mkdirSync(path.dirname(old), { recursive: true }); fs.copyFileSync(to, old); }
    put(path.join(o.backup, saved.at), to, saved);
  }
  o.onStep?.('files');
  const fresh = `${o.dbPath}.from-backup`;
  put(path.join(o.backup, 'oracle.db'), fresh, { sha256: list.db, mode: fs.existsSync(o.dbPath) ? fs.statSync(o.dbPath).mode & 0o777 : 0o600 });
  forgetVectors(fresh, list.vectors ?? []); forgetList(fresh, o.root);
  let placed = false;
  const next = openAlone(fresh); // from here on nothing of this process opens the file by its path: closing it again would take the lock away
  after.push(() => { if (placed) Bun.sleepSync(TURN_MS); letGo(next); });
  // Asked while nobody else can have it open: once it is in its place, programs work on it, and a check could find it locked.
  const check = (next.query('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
  if (check !== 'ok') throw new Error(`The copy of the backup's database does not pass its check (${check}): the database was not replaced`);
  o.onStep?.('aside');
  for (const end of ['-wal', '-shm', '-journal']) if (fs.existsSync(o.dbPath + end)) move(o.dbPath + end, path.join(replaced, `oracle.db${end}`));
  if (fs.existsSync(o.dbPath)) after.unshift(alsoAt(o.dbPath, path.join(replaced, 'oracle.db')));
  syncedDir(replaced);
  o.onStep?.('db');
  fs.renameSync(fresh, o.dbPath); // over the old one, which has its other name by now
  placed = true;
  syncedDir(path.dirname(o.dbPath));
  o.onStep?.('placed');
}

/** The list of what is embedded would say that these rows have their vectors: without their lines the next vector run makes them again. */
function forgetVectors(dbPath: string, ids: string[]): void {
  const db = new Database(dbPath, { readwrite: true });
  try {
    if (ids.length && db.query("SELECT 1 FROM sqlite_master WHERE name = 'vector_index_manifest'").get()) db.query('DELETE FROM vector_index_manifest WHERE chunk_id IN (SELECT value FROM json_each(?))').run(JSON.stringify(ids));
  } finally { db.close(); }
}

/** The list of what is closed comes back as it was. One that was made for another notes root does not: the next read makes it. */
function forgetList(dbPath: string, root: string): void {
  const db = new Database(dbPath, { readwrite: true });
  try { if (db.query("SELECT 1 FROM sqlite_master WHERE name = 'settings'").get()) dropListOfOthers(db, root); } finally { db.close(); }
}

function put(from: string, to: string, { sha256, mode, mtime }: Pick<Saved, 'sha256' | 'mode' | 'mtime'>): void {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  synced(`${to}.partial`, fs.readFileSync(from), 'w');
  if (sha256File(`${to}.partial`) !== sha256) throw new Error('A file was not copied as it is in the backup: stopped');
  if (mode !== undefined) fs.chmodSync(`${to}.partial`, mode); // a closed file does not come back open
  if (mtime !== undefined) fs.utimesSync(`${to}.partial`, new Date(), new Date(mtime)); // its age is what says it was there before a note
  fs.renameSync(`${to}.partial`, to);
  syncedDir(path.dirname(to));
}

/**
 * Give a file a second name, or on another disk, or one that knows no second names, a copy. The copy's source stays open until the answer is called:
 * closing any handle on a file takes the lock away that this process has on it.
 */
function alsoAt(from: string, to: string): () => void {
  try { fs.linkSync(from, to); return () => {}; } catch { /* a copy then */ }
  const source = fs.openSync(from, 'r'), out = fs.openSync(to, 'wx', fs.statSync(from).mode & 0o777);
  const read = new Bun.CryptoHasher('sha256'), part = Buffer.allocUnsafe(4 << 20);
  try {
    for (let n = 0; (n = fs.readSync(source, part, 0, part.length, null)) > 0;) { read.update(part.subarray(0, n)); fs.writeSync(out, part, 0, n); }
    fs.fsyncSync(out);
  } finally { fs.closeSync(out); }
  if (sha256File(to) !== read.digest('hex')) throw new Error('The present database could not be put aside: stopped');
  return () => fs.closeSync(source);
}

/** Also to another disk. */
function move(from: string, to: string): void {
  try { fs.renameSync(from, to); } catch (error) {
    if ((error as { code?: string }).code !== 'EXDEV') throw error;
    fs.copyFileSync(from, to);
    if (sha256File(from) !== sha256File(to)) throw new Error('The present database could not be put aside: stopped');
    fs.unlinkSync(from);
  }
}
