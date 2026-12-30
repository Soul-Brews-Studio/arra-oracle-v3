/**
 * The backup of the whole server a person makes before the move or its undo (docs/private-spaces.md, step 1), read back: without one that is whole and
 * has everything that is here now, `--apply` does nothing. The move's own `--backup` holds only what the move changes; this one is the way back from
 * anything else. SHA256SUMS says what is in it: a file it does not name is not, and neither is one with other bytes or behind a link that leads out.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { lookInto } from '@/cli/commands/vectors-dry-run.ts';
import { sha256File } from '@/cli/data/manifest.ts';
import { journalLengths, readJournal } from './journal.ts';
import { vectorsIn, type Leftover } from './vector-files.ts';

/** From this age on a person is told how old it is: the numbers do not show words that were changed. */
const OLD_HOURS = 6;
const isIn = (inner: string, outer: string) => `${inner}${path.sep}`.startsWith(outer + path.sep);
const bad = (why: string) => new Error(`The full backup ${why}: nothing was changed. Make a new one first (docs/private-spaces.md, step 1)`);
const says = (error: unknown) => (error instanceof Error ? error.message : String(error));
/** One spelling for a name: as SHA256SUMS has it (`./a` too), as a disk gives it, as the journal wrote it. */
const plain = (name: string) => path.normalize(name).split(path.sep).join('/').normalize();

/** The space of every note in a database, by id. Throws when it does not open or does not pass its check. */
function notesIn(db: Database): Map<string, string> {
  const check = (db.query('PRAGMA quick_check').get() as { quick_check: string }).quick_check;
  if (check !== 'ok') throw new Error(`quick_check says ${check}`);
  const notes = new Map(db.query("SELECT id, lower(COALESCE(tenant_id, 'default')) FROM oracle_documents").values() as Array<[string, string]>);
  if (!notes.size) throw new Error('it holds no note');
  return notes;
}
function bySpace(spaces: Iterable<string>): string {
  const counts = new Map<string, number>();
  for (const space of spaces) counts.set(space, (counts.get(space) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([space, n]) => `${space} ${n}`).join(', ');
}

/** The note files below a notes root, by their path from it. */
function filesIn(root: string): string[] {
  const psi = fs.realpathSync(path.join(root, 'ψ'));
  return fs.readdirSync(psi, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith('.md')).map((entry) => plain(path.join('ψ', path.relative(psi, path.join(entry.parentPath, entry.name)))));
}

/** SHA256SUMS, by name. `null`: a line that says nothing. */
function sumsOf(dir: string): Array<{ name: string; sum: string } | null> {
  return fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf-8').split('\n').filter((line) => line.trim()).map((line) => {
    const [, sum, name] = /^([0-9a-f]{64}) [ *](.+?)\r?$/i.exec(line) ?? [];
    return sum && name ? { name, sum: sum.toLowerCase() } : null;
  });
}

/** A file a move made is not in a backup from before it, but its note is, under the old name. One from a vault repo is in no backup of a server. */
function madeByAMove(root: string, has: Set<string>): (file: string) => boolean {
  const from = new Map(Object.keys(journalLengths(root)).flatMap((space) => readJournal(root, space)).map((entry) => [plain(entry.to), entry]));
  return (file) => { const entry = from.get(file.replace(/_edited-[0-9a-f]{8}(?:-\d+)?(?=\.md$)/, '')); return !!entry && (entry.base !== undefined || has.has(plain(entry.from))); };
}

/** The lines to show a person. Throws what is wrong with the folder. */
export function readFullBackup(dir: string, live: { root: string; dbPath: string }): string[] {
  const at = (name: string) => path.join(dir, name);
  if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw bad('is not there');
  const real = fs.realpathSync(dir), same = [live.root, path.dirname(live.dbPath)].map((one) => fs.realpathSync(one));
  if (same.some((one) => one === real) || isIn(real, path.join(same[0]!, 'ψ'))) throw bad('is the folder the server uses');
  for (const name of ['oracle.db', 'README.md', 'SHA256SUMS']) { const file = fs.lstatSync(at(name), { throwIfNoEntry: false }); if (!file?.isFile() || !file.size) throw bad(`has no ${name} of its own, or an empty one`); }
  if (!fs.lstatSync(at('ψ'), { throwIfNoEntry: false })?.isDirectory()) throw bad('has no folder ψ of its own');

  const listed = sumsOf(dir), whole = ({ name, sum }: { name: string; sum: string }) => { try { return isIn(fs.realpathSync(at(name)), real) && sha256File(at(name)) === sum; } catch { return false; } };
  const right = listed.filter((one) => one !== null && whole(one)) as Array<{ name: string }>, has = new Set(right.map(({ name }) => plain(name)));
  if (right.length < listed.length) throw bad(`has ${listed.length - right.length} file(s) that are missing, a link, or not as SHA256SUMS says (\`shasum -a 256 -c SHA256SUMS\` in it names them)`);
  if (!has.has('oracle.db')) throw bad('is not whole: SHA256SUMS does not name its oracle.db');
  let rows: Map<string, string>;
  try { rows = lookInto(at('oracle.db'), notesIn); } catch (error) { throw bad(`does not read back (${says(error)})`); }
  const files = [...has].filter((name) => name.startsWith('ψ/') && name.endsWith('.md'));
  if (!files.length) throw bad('holds no note file');

  // Everything that is here now has to be in it. A database nobody can read is a reason for the undo, not one against it.
  let now: Map<string, string> | null = null, why = '', here: string[] = [];
  try { now = lookInto(live.dbPath, notesIn); } catch (error) { why = says(error); }
  try { here = filesIn(live.root); } catch { /* no notes folder: an undo has nothing to compare */ }
  const later = [...now ?? []].filter(([id]) => !rows.has(id)).map(([, space]) => space), moved = madeByAMove(live.root, has);
  if (later.length) throw bad(`is not of this state: its database does not have note(s) that are here now: ${bySpace(later)}`);
  const missing = here.filter((file) => !has.has(file) && !moved(file)).length;
  if (missing) throw bad(`is not of this state: ${missing} note file(s) that are here now are not in it`);

  const made = fs.statSync(at('oracle.db')).mtime, hours = Math.floor((Date.now() - made.getTime()) / 3_600_000);
  return [
    `Full backup read back, its database made ${made.toISOString()}. Rows: ${bySpace(rows.values())}. Note files: ${files.length}.`,
    `The server now. ${now ? `Rows: ${bySpace(now.values())}.` : `ITS DATABASE CANNOT BE READ (${why}).`} Note files: ${here.length}.`,
    ...(hours >= OLD_HOURS ? [`It is ${hours} hours old: words that were changed since are not in it.`] : []),
  ];
}

/** The vectors the move takes out go for good, and its own backup names them only. So the full one has to have them. The lines to show, or what is missing. */
export function holdsVectors(dir: string, dataDir: string, found: Leftover[]): string[] {
  const has = new Set(sumsOf(dir).map((one) => one && plain(one.name))), others: Leftover[] = [];
  for (const file of new Set(found.map((one) => one.file))) {
    const mine = found.filter((one) => one.file === file), name = plain(path.relative(dataDir, file));
    if (mine[0]!.engine !== 'sqlite-vec' || name.startsWith('../') || path.isAbsolute(name)) { others.push(...mine); continue; }
    if (!has.has(name)) throw bad(`has no ${name}, and ${vectorsIn(mine)} vector(s) go out of the server's`);
    const missing = lookInto(path.join(dir, name), (db) => mine.reduce((sum, { collection, ids }) => sum + ids.length - held(db, collection, ids), 0));
    if (missing) throw bad(`is not whole: ${missing} of ${vectorsIn(mine)} vector(s) the move takes out are not in its ${name}`);
  }
  return others.length ? [`${vectorsIn(others)} vector(s) go out of a store that no full backup has (${[...new Set(others.map(({ file }) => file))].join(', ')}): an index run makes them again`] : [];
}
const held = (db: Database, collection: string, ids: string[]): number => (db.query('SELECT 1 FROM sqlite_master WHERE name = ?').get(`${collection}_meta`) === null ? 0
  : (db.query(`SELECT count(DISTINCT id) AS n FROM "${collection}_meta" WHERE id IN (SELECT value FROM json_each(?))`).get(JSON.stringify(ids)) as { n: number }).n);
