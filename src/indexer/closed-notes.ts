/**
 * The one list of what is closed: rows of other spaces, and files in shared folders, that hold text of a private note or may
 * hold it. `notes move-private-files` takes out what is certain. Until it ran, and for good where nothing says for certain whose
 * a row is, no read may show it: every reader of the row table asks `openRows` (SQL), `openRow` (drizzle) or `closedAmong` (ids),
 * and every reader of files `closedFiles`. tests/build/readers-ask-what-is-open.test.ts holds them to it.
 *
 * Closed is not deleted: the row and the file stay where they are, and are counted (left-count.ts). A person who finds a page of his own
 * closed: one that only has the name of a private note is open under another name, one that has its words is open without them, each once it is indexed again.
 *
 * The list is kept in the settings table, so that a query costs one look at it, and every process has the same one. It is made
 * new by whoever writes copies (an index run, a hub sync, `mine`, the move) and by the count of /api/health after the start.
 * When there is none, or it was made for other private spaces, by an older rule or in another database (a copy), the first read makes it.
 *
 * It is made for one notes root, the server's, and says which. The server, the move and the undo make it for their own, whatever stands in it. A run,
 * a sync or `mine` of a process with another root (`ORACLE_REPO_ROOT=<a project> bun run index`) cannot see the files the list is about: it adds the rows
 * it finds itself, and leaves the rest. Nobody reads through the root in the list, it is only compared: a copied database names the one it was copied from.
 */
import type { Database } from 'bun:sqlite';
import path from 'node:path';
import { sql, type SQL } from 'drizzle-orm';
import { REPO_ROOT } from '../config.ts';
import { dropMap3dDisk } from '../db/map3d-disk.ts';
import { strayCopies } from '../cli/notes/strays.ts';
import { tracesNaming } from '../cli/notes/traces.ts';
import { placeOf } from '../cli/notes/given-now.ts';
import { groundReader } from '../middleware/private-ground.ts';
import { findClosed, ONLY, spaceIn, WORDS, type Closed, type Given } from './find-closed.ts';
import { givenPaths, privateState, stampOf } from './given-back.ts';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { vaultOf } from '../vault/vault-of.ts';
import { byPlace, psiOf } from './notes-place.ts';
import { isIndexCopy, partOfPrivateNote, writesNoFile, type IdRow } from './index-copy.ts';
import { noteIdsOf } from './private-docs.ts';
import { keepPrivateSince } from './private-since.ts';
import { realOf } from './row-source.ts';
import { trueToFile } from './true-to-file.ts';
import { leftAmong, noteVectorsToRemove } from './vectors-to-remove.ts';
import { realPlace } from '../util/state-file.ts';

export { findClosed, type Closed } from './find-closed.ts';

const KEY = 'private_closed_notes', FIRST = 'private_closed_first', RULE = 9;
interface Kept { at: number; stored: boolean; rows: Set<string>; files: Map<string, string>; tag: string; /** The ψ it was made for. */ psi: string; given: Array<[string, Given]>; state?: string; looked?: string }

const places = new WeakMap<object, string>(), placeOfDb = (file: string) => { try { return realPlace(file, true); } catch { return file; } }; // one in memory has none
let seen = new WeakMap<object, Kept>(), ours = false;
/** What a list is good for: this rule, these private spaces, this database. */
function tagNow(sqlite: Database): string {
  if (!places.has(sqlite)) places.set(sqlite, placeOfDb(sqlite.filename));
  return `${RULE}:${[...privateSpaces()].sort().join(',')}:${places.get(sqlite)}`;
}
const NONE: Kept = { at: 0, stored: true, rows: new Set(), files: new Map(), tag: '', psi: '', given: [] };
/** The server says so before it listens: a list that another process made for its own notes root is none here. */
export const keepListForHere = (): void => { ours = true; seen = new WeakMap(); };

const keep = (at: number, stored: boolean, tag: string, psi: string, { rows, files, given, state }: Closed): Kept => ({ at, stored, tag, psi, rows: new Set(rows), files: new Map(Object.entries(files)), given: Object.entries(given ?? {}), state });

/** When the list was made, 0 when there is none. */
export const closedSince = (sqlite: Database): number => (sqlite.query('SELECT updated_at AS at FROM settings WHERE key = ?').get(KEY) as { at: number } | null)?.at ?? 0;
const setting = (sqlite: Database, key: string) => (sqlite.query('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | null)?.value;
const closedFirst = (sqlite: Database) => JSON.parse(setting(sqlite, FIRST) ?? '[]') as string[];

/** The list with other rows, and the rows runs have closed first. `write`: what the list says then; null leaves it as it is. Later than the one before also when the clock did not move: a reader knows a new list by it. */
function change(sqlite: Database, done: ReadonlySet<string>, more: string[], write: (first: string[]) => string | null): void {
  sqlite.transaction(() => {
    const first = [...new Set([...closedFirst(sqlite), ...more])].filter((id) => !done.has(id)), value = write(first);
    if (first.length) sqlite.query('INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = ?3').run(FIRST, JSON.stringify(first), Date.now());
    else sqlite.query('DELETE FROM settings WHERE key = ?').run(FIRST);
    if (value === null) return;
    if (setting(sqlite, KEY) !== value) dropMap3dDisk(sqlite.filename); // a kept answer of the map may name what is closed now
    sqlite.query('INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = max(?3, settings.updated_at + 1)').run(KEY, value, Date.now());
  }).immediate();
  seen.delete(sqlite); // one that was taken away and made again may carry the time of the one in memory
}
const NOBODY: ReadonlySet<string> = new Set();

/**
 * Write the list down. `since`: what `closedSince` said before a search that took a while; a list somebody made meanwhile is newer and stays. `both`: for whoever wrote
 * rows or has no list to go by. That newer list may not know his rows, nor his the others': what either closes is closed, until the next search. `done`: the
 * rows of the run that asks; what other runs closed first stays closed, their rows may not have been there yet.
 */
export function storeClosed(sqlite: Database, closed: Closed, since?: number, root = REPO_ROOT, done = NOBODY, both = false): void {
  if (privateSpaces().size === 0) return;
  const tag = tagNow(sqlite), psi = psiOf(root);
  let old = false;
  change(sqlite, done, [], (first) => {
    const last = JSON.parse(setting(sqlite, KEY) ?? '{}') as Closed & { tag?: string; psi?: string }, now = since === undefined || closedSince(sqlite) === since ? null : last;
    if ((old = now !== null && (!both || !now.rows))) return null; // taken away meanwhile: the next read makes a new one
    const its = now?.tag === tag && now.psi === psi ? now : null, rows = new Set([...closed.rows, ...its?.rows ?? [], ...first]);
    noteVectorsToRemove(sqlite, (last.rows ?? []).filter((id) => !rows.has(id))); // open again, or gone: its vector still says what it was closed for
    return JSON.stringify({ tag, psi, ...closed, files: { ...its?.files, ...closed.files }, rows: [...rows] });
  });
  if (!old) keepPrivateSince(sqlite, root);
}

const failed = (what: string, error: unknown) => console.warn(`[Private spaces] ${what}: ${error instanceof Error ? error.message : String(error)}`);

/**
 * For whoever just wrote rows, or moved files. `vault`: null for a copied data folder, whose settings name the vault of the original. When it fails there
 * is no list, and the next read has to make one: never an old list taken for a new one.
 */
export function refreshClosed(sqlite: Database, root = REPO_ROOT, { vault, done = NOBODY }: { vault?: string | null; done?: ReadonlySet<string> } = {}): void {
  if (privateSpaces().size === 0) return;
  const since = closedSince(sqlite);
  try { storeClosed(sqlite, findClosed(sqlite, root, vault), since, root, done, true); } catch (error) {
    dropClosedList(sqlite);
    failed('the list of closed notes could not be made', error);
  }
}

/** The ψ of the server's notes root: the list says which. Without a list, that of this process. */
export function notesPsi(sqlite: Database): string {
  if (privateSpaces().size === 0) return psiOf(REPO_ROOT);
  const last = seen.get(sqlite), value = last?.stored && last.at === closedSince(sqlite) ? last : JSON.parse(setting(sqlite, KEY) ?? '{}') as { tag?: string; psi?: string };
  return value.tag === tagNow(sqlite) ? value.psi! : psiOf(REPO_ROOT);
}
/** Do these files count from there or from the vault, so that their names are the ones a `source_file` has? */
export const isNotesPlace = (sqlite: Database, root: string): boolean => { const vault = vaultOf(sqlite); return psiOf(root) === notesPsi(sqlite) || (vault !== null && realOf(root) === realOf(vault)); };
/** Does one of these files of `root` lie there, by itself or behind a link? Only there a file is closed by its name. */
export function inNotesPlace(sqlite: Database, root: string, files: Iterable<string>): boolean {
  const vault = vaultOf(sqlite), places = [notesPsi(sqlite), ...vault ? [realOf(vault)] : []].map((dir) => dir + path.sep);
  for (const file of files) { const at = realOf(path.resolve(root, file)); if (places.some((place) => at.startsWith(place))) return true; }
  return false;
}
/** The list as it is, with these rows closed too. */
const withRows = (sqlite: Database, ids: string[]) => { const value = setting(sqlite, KEY); if (!value) return null; const list = JSON.parse(value) as Closed; return JSON.stringify({ ...list, rows: [...new Set([...list.rows, ...ids])] }); };

/** An index run is about to store rows with words of a private note: closed before they are there, and in every list somebody makes until that run is done. */
export function closeFirst(sqlite: Database, ids: string[]): void {
  if (ids.length) change(sqlite, NOBODY, ids, () => withRows(sqlite, ids));
}

/** The end of an index run, a sync or `mine`: `ids` are the rows it wrote or looked at. */
export function refreshAfterRun(sqlite: Database, ids: Iterable<string>): void {
  if (privateSpaces().size === 0) return;
  const done = new Set(ids);
  if (notesPsi(sqlite) === psiOf(REPO_ROOT)) return refreshClosed(sqlite, REPO_ROOT, { done });
  try {
    const { sure, unsure, along } = strayCopies(sqlite, { root: REPO_ROOT, vaultRoot: vaultOf(sqlite), traces: tracesNaming(sqlite), give: [], doubt: new Set() });
    const its = [...closedFirst(sqlite), ...[...sure, ...unsure].map(({ row }) => row.id), ...along].filter((id) => done.has(id));
    change(sqlite, done, [], () => withRows(sqlite, its));
  } catch (error) { failed('the rows of this run were not added to the list of closed notes; what it closed first stays closed', error); }
}

/** Take the list away: the next read makes a new one, and that one cannot see which rows were closed until then. */
export const dropClosedList = (sqlite: Database) => { noteVectorsToRemove(sqlite, (JSON.parse(setting(sqlite, KEY) ?? '{}') as Partial<Closed>).rows ?? []); sqlite.query('DELETE FROM settings WHERE key = ?').run(KEY); };
/** The same, when it was made for another notes root. */
export function dropListOfOthers(sqlite: Database, root: string): void {
  const list = JSON.parse(setting(sqlite, KEY) ?? '{}') as { psi?: string };
  if (list.psi !== psiOf(root)) dropClosedList(sqlite);
}

/** The list, and of the files a person gave back the ones that may not be open now: asked at every read, an entry is no right. */
function kept(sqlite: Database): Kept {
  let list = listed(sqlite);
  if (!list.given.length) return list;
  const change = JSON.stringify([sqlite.query('PRAGMA data_version').get(), sqlite.query('SELECT total_changes() AS n').get()]);
  const roots = { root: REPO_ROOT, vaultRoot: vaultOf(sqlite) };
  const edited = list.given.some(([file, { stamp }]) => { const now = stampOf(placeOf(roots, file)); return now !== null && now !== stamp; }); // its words are judged anew
  // Or somebody wrote to the database: did a private space learn or trace something?
  if (edited || (list.looked !== change && privateState(sqlite, privateSpaces()) !== list.state)) list = listed(sqlite, true);
  list.looked = change;
  const paths = givenPaths(sqlite), groundOf = groundReader([roots.root, roots.vaultRoot]);
  const shut = list.given.filter(([file]) => { const place = placeOf(roots, file); return !place || !paths.has(place) || groundOf(file) !== undefined; });
  if (!shut.length) return list;
  return { ...list, stored: false, rows: new Set([...list.rows, ...shut.flatMap(([, { rows }]) => rows)]), files: new Map([...list.files, ...shut.map(([file, { space }]) => [file, `${space}${ONLY}`] as const)]) };
}

function listed(sqlite: Database, anew = false): Kept {
  if (privateSpaces().size === 0) return NONE;
  const tag = tagNow(sqlite), last = seen.get(sqlite);
  let row: { at: number } | null;
  try { row = sqlite.query('SELECT updated_at AS at FROM settings WHERE key = ?').get(KEY) as { at: number } | null; } catch (error) {
    if (/no such table/i.test(String(error))) return NONE; // not a notes database: nothing was ever moved or indexed here
    throw error;
  }
  if (!anew && last && last.tag === tag && (row ? last.at === row.at : !last.stored)) return last;
  if (row && !anew) {
    const value = JSON.parse(setting(sqlite, KEY)!) as Closed & { tag: string; psi: string };
    if (value.tag === tag && (!ours || value.psi === psiOf(REPO_ROOT))) { const now = keep(row.at, true, tag, value.psi, value); seen.set(sqlite, now); return now; }
  }
  const psi = psiOf(REPO_ROOT), closed = findClosed(sqlite);
  const written = (): { value: string; at: number } | null => {
    try { storeClosed(sqlite, closed, row?.at ?? 0, REPO_ROOT, NOBODY, true); return sqlite.query('SELECT value, updated_at AS at FROM settings WHERE key = ?').get(KEY) as { value: string; at: number } | null; } catch { return null; } // a read-only handle, or somebody is writing: kept here
  };
  const its = written(), said = its && JSON.parse(its.value) as Closed & { tag: string; psi: string };
  const now = its && said?.tag === tag && said.psi === psi ? keep(its.at, true, tag, psi, said) : keep(row?.at ?? 0, false, tag, psi, closed);
  seen.set(sqlite, now);
  return now;
}

/** The condition itself, without AND; null when nothing is closed. */
function condition(sqlite: Database, row: string): string | null {
  const { rows, stored } = kept(sqlite);
  if (!rows.size) return null;
  const list = stored ? `(SELECT value FROM settings WHERE key = '${KEY}'), '$.rows'` : `'${JSON.stringify([...rows]).replace(/'/g, "''")}'`;
  // By row number: every index has it, so a count that reads an index alone still does.
  return `${row}.rowid NOT IN (SELECT closed.rowid FROM oracle_documents closed WHERE closed.id IN (SELECT value FROM json_each(${list})))`;
}

/** ` AND <alias>.rowid NOT IN (…)` for a query over oracle_documents, or nothing. */
export function openRows(sqlite: Database, alias = 'd'): string {
  const is = condition(sqlite, alias);
  return is ? ` AND ${is}` : '';
}

/** The same for a drizzle query; `and(...)` leaves an undefined one out. */
export function openRow(db: unknown, alias = 'oracle_documents'): SQL | undefined {
  const is = condition((db as { $client: Database }).$client, `"${alias}"`);
  return is ? sql.raw(is) : undefined;
}

/** Of these ids (documents, chunks, entities), the closed ones: the closest note it can belong to (its own id first) is closed, or a copy of a private note had it: a vector store may hold the text still. */
export function closedAmong(sqlite: Database, ids: Iterable<string>): Set<string> {
  if (privateSpaces().size === 0) return new Set();
  const { rows } = kept(sqlite), asked = [...ids], out = leftAmong(sqlite, asked);
  if (!rows.size) return out;
  const row = sqlite.query('SELECT 1 FROM oracle_documents WHERE id = ?'), noteOf = (id: string) => noteIdsOf(id).find((one) => rows.has(one) || row.get(one));
  for (const id of asked) if (rows.has(noteOf(id) ?? '')) out.add(id);
  return out;
}

/** Did a person give the file at this real place back to the default space, and may it still be open? */
export function openAsGiven(sqlite: Database, place: string): boolean {
  const { given, files } = kept(sqlite), roots = { root: REPO_ROOT, vaultRoot: given.length ? vaultOf(sqlite) : null };
  return given.some(([file]) => !files.has(file) && placeOf(roots, file) === place);
}

/**
 * Of these files, the ones the list closes for `me`. What a tool of `me` wrote there stays its own. `root`: what the names count from; without one, and in the
 * notes root and the vault, they are as a `source_file` spells them. `run`: an index run asks.
 */
export function closedFiles(sqlite: Database, files: Iterable<string>, me: string, root?: string, run = false): Set<string> {
  const { files: closed, psi } = kept(sqlite), out = new Set<string>(), partOf = partOfPrivateNote(sqlite);
  if (!closed.size) return out;
  const rows = sqlite.query('SELECT id, source_file, tenant_id, created_by FROM oracle_documents WHERE source_file = ?');
  const vaultRoot = vaultOf(sqlite), isTrue = trueToFile(sqlite, (file) => [REPO_ROOT, vaultRoot].flatMap((dir) => (dir ? [path.resolve(dir, file)] : [])));
  const named = root === undefined || psiOf(root) === psi || (vaultRoot && realOf(root) === realOf(vaultRoot)) ? null : byPlace(closed.keys(), vaultRoot, psi, psi === psiOf(REPO_ROOT));
  for (const file of files) for (const name of named ? named.get(realOf(path.resolve(root!, file))) ?? [] : [file]) {
    const value = closed.get(name), owner = value && spaceIn(value);
    if (value === undefined || (value !== '' && owner === me) || (run && value.endsWith(WORDS))) continue;
    if (value !== '' && value === owner && (rows.all(name) as IdRow[]).some((row) => canonicalSpaceId(row.tenant_id ?? 'default') === me && !writesNoFile(row) && !isIndexCopy(row) && !partOf(row) && isTrue(row))) continue;
    out.add(file);
  }
  return out;
}
