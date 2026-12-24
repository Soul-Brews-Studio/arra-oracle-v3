/**
 * Notes another space wrote into a folder this run reads. A learning's file sits in a shared ψ/memory/, and its row says
 * whose it is. An indexer makes several documents of one file (a section, a chunk), under ids nobody holds yet, so the
 * takeover guard, which looks at each id, let them through: the text of one space became rows of another. Every document
 * of such a file is the owner's, whatever id it has, also when the file was written long ago.
 *
 * - It holds for every named space, also on a server without a private one (docs/private-spaces.md, "Named spaces").
 * - Only a row a tool stored says whose a file is. A row an index run made (index-copy.ts) says nothing, whatever space it
 *   is in: that run read the shared notes too. Nor does a row of POST /api/doc, which writes no file.
 * - A named space owns the file its note was written to: the row holds the note's own id (`learning_<file name>` or
 *   `<file name>`) and that file.
 * - A private space owns more: also a file that carries the id or the text of one of its notes, wherever it lies now. But a
 *   file with neither, which a row merely points at or shares a name with, was written by somebody else, and so was one
 *   that is older than the note. What cannot be read is held to be the private space's. The text counts only of notes from before
 *   the private spaces had folders of their own, as it was stored (note-words.ts): a later one may quote anybody's file.
 * - A trace writes a file for each learning it was given, and no row. Other traces may cite it: the file belongs to the
 *   trace whose question it repeats, else to the first one that names it.
 * - A name counts where the server keeps its notes. A run of another folder asks for the place of a file (named-file.ts), and does not go by its words: a page
 *   there with words of a private note is closed and stored, not left out (leave-out.ts).
 * - A file the move command took out before and that came back (moved-files.ts) is still the private space's.
 * - A note of the default space is nobody's secret: a named space's run over the shared folder reads it as before.
 * - What a file says itself, by its folder or its head (whose-file.ts), closes it as well, also when no row and no list of private
 *   spaces knows anything: that is a rebuild on a new machine. Only the row of a tool's own note stands against a word in a head.
 */
import type { Database } from 'bun:sqlite';
import path from 'node:path';
import { REPO_ROOT } from '../config.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';
import { ftsContentIn } from '../search/fts-lookup.ts';
import { openAsGiven } from './closed-notes.ts';
import { trueToFile } from './true-to-file.ts';
import { isTextOf, olderThan, SLACK_MS, traceWrote } from './file-evidence.ts';
import { isIndexCopy, isNoteOfItsFile, noteIdsOf, partOfPrivateNote, writesNoFile, type IdRow } from './index-copy.ts';
import { isMovedCopy, movedToOthers } from './moved-files.ts';
import { namedFiles } from './named-file.ts';
import { readHead, type NoteHead } from './note-head.ts';
import { closedToReader, closedToRun, whoseFile, type Whose } from './whose-file.ts';
import { withoutExpansions } from '../search/acronyms.ts';
import { realPlace } from '../util/state-file.ts';
import { firstWords, storedBefore } from './note-words.ts';

/** `since`: when the file was there first, for a file that does not lie under the root. `head`: what its head says; read from the disk unless given. */
type Doc = { id: string; source_file: string; note_hash?: string; since?: number; head?: NoteHead | null };
/** What a file says about itself against this space, and whether a tool of this space wrote it all the same. */
export interface Said { whose: Whose; kept: boolean }
type Row = IdRow & { created_at: number; indexed_at: number; at: number; project: string | null };
export interface OwnerRule {
  /** Only what belongs to a private space. */
  onlyPrivate?: boolean;
  /** What the source files are relative to; the notes root unless given. */
  root?: string;
  /** The documents are spellings of one file, and this is where it lies. */
  file?: string;
  /** Who asks: an index run, or somebody who reads by path. `rows`: only what rows and traces say, for whoever takes rows away. */
  asks?: 'run' | 'reader' | 'rows';
  /** Is filled with the files that say something against this space: the run tells them at its end (left-for.ts). */
  said?: Map<string, Said>;
}
const IN_VAULT = /(?:^|\/)ψ\//;
const own = (row: Row) => canonicalSpaceId(row.tenant_id ?? 'default');
const written = (row: Row) => !writesNoFile(row) && !isIndexCopy(row);

/** Of these documents' source files, the ones that belong to a space other than `tenantId`. */
export function filesOfOtherSpaces(sqlite: Database, documents: Doc[], tenantId: string, rule: OwnerRule = {}): Set<string> {
  const me = canonicalSpaceId(tenantId);
  const others = new Set<string>();
  const files = new Set<string>();
  const byName = new Map<string, Set<string>>(), carried = new Map<string, Set<string>>(), byText = new Map<string, Set<string>>();
  const put = (map: Map<string, Set<string>>, key: string, file: string) => { const known = map.get(key); if (known) known.add(file); else map.set(key, new Set([file])); };
  const since = new Map<string, number>(), heads = new Map<string, NoteHead | null>();
  for (const { id, source_file: file, note_hash: text, since: there, head } of documents) {
    if (!IN_VAULT.test(file)) continue; // a plugin's or a hub's path is the same in every space and names no file here
    if (!files.has(file)) { files.add(file); for (const name of noteIdsOf(file).slice(0, 2)) put(byName, name, file); }
    if (text) put(byText, text, file);
    if (there !== undefined) since.set(file, there);
    if (head !== undefined) heads.set(file, head);
    const whole = id.replace(/__chunk_\d+$/, '');
    put(carried, whole, file);
    put(carried, whole.replace(/_\d+$/, ''), file); // a section is <id>_<n>
  }
  if (files.size === 0) return others;
  const disk = (file: string) => rule.file ?? path.resolve(rule.root ?? REPO_ROOT, file);
  const { runElsewhere, namesOf, onlyNamed, ofAnother } = namedFiles(sqlite, disk, rule), called = new Map<string, string[]>();
  for (const file of files) for (const name of namesOf(file)) called.set(name, [...called.get(name) ?? [], file]);
  const counts = (row: Row) => written(row) && own(row) !== me && own(row) !== 'default' && (!rule.onlyPrivate || isPrivateSpace(own(row)));

  const isIts = (file: string, id: string) => { try { return isTextOf(sqlite, file, [id]); } catch { return false; } };
  let early: ReturnType<typeof storedBefore> | null = null;
  const isOld = (createdAt: number) => (early ??= storedBefore(sqlite))(createdAt);
  // The file of a private note, or one that only shares its name or is only pointed at? The file has the last word.
  const claim = (row: Row, file: string) => {
    if (others.has(file)) return;
    if (called.get(row.source_file)?.includes(file) && isNoteOfItsFile(row) && row.source_file.includes('ψ/memory/learnings/') && !onlyNamed(file, row)) { if (!before(disk(file), row.created_at)) others.add(file); return; }
    const old = !runElsewhere && isOld(row.created_at);
    try { if (isTextOf(sqlite, disk(file), [row.id], old) && !olderThan(disk(file), row.created_at)) others.add(file); } catch { if (old) others.add(file); }
  };
  for (const row of rowsWhere(sqlite, 'id', [...new Set([...byName.keys(), ...carried.keys()])])) {
    if (!counts(row)) continue;
    const named = new Set([...byName.get(row.id) ?? [], ...carried.get(row.id) ?? []]);
    if (isPrivateSpace(own(row))) for (const file of named) claim(row, file);
    else if (named.has(row.source_file) && isNoteOfItsFile(row) && (!runElsewhere || isIts(disk(row.source_file), row.id))) others.add(row.source_file);
  }
  for (const file of traceFilesOfOthers(sqlite, me, files, disk, rule.onlyPrivate === true, runElsewhere)) others.add(file);
  const selfClosed = () => { for (const file of closedByItself(sqlite, files, heads, disk, me, rule)) others.add(file); return others; }; // last: nothing opens these
  if (privateSpaces().size === 0) return selfClosed();

  const pointed: Array<{ row: Row; file: string }> = [], ownRows = new Map<string, Row[]>(), partOf = partOfPrivateNote(sqlite), isTrue = trueToFile(sqlite, (file) => [disk(file)]);
  for (const row of rowsWhere(sqlite, 'source_file', [...called.keys()])) for (const file of called.get(row.source_file)!) {
    if (own(row) === me) ownRows.set(file, [...ownRows.get(file) ?? [], row]);
    else if (counts(row) && isPrivateSpace(own(row))) { claim(row, file); if (!onlyNamed(file, row)) pointed.push({ row, file }); }
  }
  const known = new Map<string, { since: number; at: number }>();
  /** Since when this space has rows on the file, 0 when a tool of its own wrote the note; and the place of the first one: a row keeps it however often it is indexed again. Not one that is pointed at the file or of another file of that name. */
  const mine = (file: string) => {
    if (!known.has(file)) known.set(file, (ownRows.get(file) ?? []).filter((row) => isTrue(row) && !ofAnother(file, row)).reduce((seen, row) => ({ since: Math.min(seen.since, written(row) && !partOf(row) ? 0 : row.indexed_at), at: Math.min(seen.at, row.at) }), { since: Infinity, at: Infinity }));
    return known.get(file)!;
  };
  // A private note's row names the file, and neither its id nor its words are in it any more, or the file looks older than the row
  // (put back with its times). Whose it is is not certain: closed for everybody else, and the move counts it. It is this space's
  // when a tool of its own wrote a note there, or when it had the file in its index before.
  for (const { row, file } of pointed) if (mine(file).since !== 0 && mine(file).at >= row.at) others.add(file);
  // An old copy of a moved file is back: known by its bytes, or by its old name unless a tool of this space wrote a note there since.
  const moved = movedToOthers(rule.root ?? REPO_ROOT, me);
  // The same question and finding on one day give two spaces two equal files: the one a trace or a tool of this space wrote is its own.
  const wrote = moved.bytes.size > 0 || byText.size > 0 ? traceFilesOf(sqlite, me, files, disk) : new Set<string>();
  const isMine = (file: string) => mine(file).since === 0 || wrote.has(file);
  for (const file of files) if ((moved.names.has(file) || isMovedCopy(disk(file), moved)) && !isMine(file)) others.add(file);
  if (byText.size > 0 && !runElsewhere) for (const { hash, born, at } of privateTexts(sqlite, me, isOld)) {
    for (const file of byText.get(hash) ?? []) if (!isMine(file) && mine(file).since >= born - SLACK_MS && mine(file).at > at && (since.get(file) ?? Infinity) >= born - SLACK_MS && !before(disk(file), born)) others.add(file);
  }
  // The server's owner gave the file back to the default space (notes give-back).
  if (me === 'default') for (const file of others) { const at = real(disk(file)); if (at && openAsGiven(sqlite, at)) others.delete(file); }
  return selfClosed();
}

/** The note of a tool of this space is this space's, whatever somebody typed into its head. A folder is stronger than a row, and so is a file that says it is private when nobody told this server so. */
const rowStands = (whose: Whose, me: string | undefined) => (whose.space === me ? whose.unplaced !== 'not known as private' : whose.by !== 'folder');

/** Of `files`, the ones on which a tool of this space stored a note (undefined: of any space that is not private). */
function storedByTool(sqlite: Database, files: string[], me: string | undefined, disk: (file: string) => string): Set<string> {
  const out = new Set<string>(), partOf = partOfPrivateNote(sqlite), isTrue = trueToFile(sqlite, (file) => [disk(file)]);
  for (const row of files.length ? rowsWhere(sqlite, 'source_file', files) : []) {
    if ((me === undefined ? !isPrivateSpace(own(row)) : own(row) === me) && written(row) && !partOf(row) && isTrue(row)) out.add(row.source_file);
  }
  return out;
}

/** Of `files`, the ones that say themselves that they are not for `me`. */
function closedByItself(sqlite: Database, files: Set<string>, heads: Map<string, NoteHead | null>, disk: (file: string) => string, me: string, rule: OwnerRule): string[] {
  if (rule.asks === 'rows') return [];
  const closed = new Map<string, Whose>();
  for (const file of files) {
    const head = heads.get(file), whose = whoseFile(file, head === undefined ? readHead(disk(file)) : head);
    if (rule.onlyPrivate && !whose.secret) continue;
    if (rule.asks === 'reader' ? closedToReader(whose, me) : closedToRun(whose, me)) closed.set(file, whose);
  }
  const kept = storedByTool(sqlite, [...closed].filter(([, whose]) => rowStands(whose, me)).map(([file]) => file), me, disk);
  for (const [file, whose] of closed) rule.said?.set(file, { whose, kept: kept.has(file) });
  return [...closed.keys()].filter((file) => !kept.has(file));
}

/**
 * The same for one file, by every name it may be stored under: closed to a caller in `me` (undefined: one who asks for all spaces)? `file`: where
 * it lies; null: only its text is known, and no row speaks for that.
 */
export function closedToCaller(sqlite: Database, forms: string[], file: string | null, me: string | undefined, head: NoteHead | null = file === null ? null : readHead(file)): boolean {
  const all = (forms.length || file === null ? forms : [file]).map((form) => whoseFile(form, head));
  const whose = all.find(({ by }) => by === 'folder') ?? all.find(({ by }) => by === 'project') ?? all[0];
  if (!whose || !closedToReader(whose, me)) return false;
  return !(file !== null && rowStands(whose, me) && storedByTool(sqlite, forms, me, () => file).size > 0);
}

const real = (file: string) => { try { return realPlace(file); } catch { return null; } };
const before = (file: string, born: number) => { try { return olderThan(file, born); } catch { return false; } };

/** As the server names the file a trace writes. Behind a project or another folder it is a caller's own word. */
const TRACE_FILE = /^ψ\/memory\/learnings\/\d{4}-\d{2}-\d{2}_trace-[^/]*\.md$/;

/** The learning files a list of a trace's `found_learnings` names that a trace wrote itself. */
export function traceFilesIn(foundLearnings: string): string[] {
  try {
    const list = JSON.parse(foundLearnings) as unknown;
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string' && TRACE_FILE.test(item)) : [];
  } catch { return []; }
}

/** Of `files`, the ones a trace of `me` wrote: it names the file, and the file repeats its question. */
export function traceFilesOf(sqlite: Database, me: string, files: Iterable<string>, disk: (file: string) => string): Set<string> {
  const asked = new Set([...files].filter((file) => TRACE_FILE.test(file))), out = new Set<string>();
  if (asked.size === 0 || !sqlite.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'trace_log'").get()) return out;
  const theirs = new Set<string>(), rows = sqlite.query("SELECT lower(COALESCE(tenant_id, 'default')) AS space, query, found_learnings FROM trace_log WHERE instr(found_learnings, '_trace-') > 0").all() as { space: string; query: string; found_learnings: string }[];
  for (const row of rows) for (const file of traceFilesIn(row.found_learnings)) {
    if (asked.has(file) && (row.space === me || isPrivateSpace(row.space)) && traceWrote(disk(file), row.query) === true) (row.space === me ? out : theirs).add(file);
  }
  return new Set([...out].filter((file) => !theirs.has(file))); // a private space's trace asked the same: not certain
}

/** Of `files`, the trace files whose own trace is another named space's. */
function* traceFilesOfOthers(sqlite: Database, me: string, files: Set<string>, disk: (file: string) => string, onlyPrivate: boolean, elsewhere: boolean): Generator<string> {
  const asked = new Set([...files].filter((file) => TRACE_FILE.test(file)));
  if (asked.size === 0 || !sqlite.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'trace_log'").get()) return;
  const rows = sqlite.query("SELECT tenant_id, query, found_learnings FROM trace_log WHERE instr(found_learnings, '_trace-') > 0 ORDER BY rowid") // not by the time: a caller may set that
    .all() as { tenant_id: string | null; query: string; found_learnings: string }[];
  const naming = new Map<string, { space: string; query: string }[]>();
  for (const row of rows) for (const file of traceFilesIn(row.found_learnings)) {
    if (asked.has(file)) naming.set(file, [...(naming.get(file) ?? []), { space: canonicalSpaceId(row.tenant_id ?? 'default'), query: row.query }]);
  }
  for (const [file, traces] of naming) {
    const says = traces.map((trace) => traceWrote(disk(file), trace.query));
    if (says.every((answer) => answer === false) || (elsewhere && !says.includes(true))) continue; // it repeats another question: all of these only cite it. In a project folder the name alone says nothing
    const may = traces.filter((_, i) => (says.includes(true) ? says[i] === true : says[i] === null));
    const owner = (may.find((trace) => isPrivateSpace(trace.space)) ?? may[0]!).space; // the same question can be asked by anybody: then it is not certain, and the private one keeps it
    if (owner !== me && owner !== 'default' && (!onlyPrivate || isPrivateSpace(owner))) yield file;
  }
}

/** The text hash of every old note a private space other than `me` wrote, and since when it is there. */
function* privateTexts(sqlite: Database, me: string, isOld: (createdAt: number) => boolean): Generator<{ hash: string; born: number; at: number }> {
  const spaces = [...privateSpaces()].filter((space) => space !== me);
  if (spaces.length === 0) return;
  const rows = (sqlite.query(`SELECT rowid AS at, id, source_file, tenant_id, created_by, created_at, indexed_at, project FROM oracle_documents
    WHERE lower(tenant_id) IN (${spaces.map(() => '?').join(',')}) AND instr(source_file, 'ψ/') > 0`).all(...spaces) as Row[]).filter(written); // the words of a row without a file (POST /api/doc) are no sign that a file is its note
  const notes = new Map(rows.filter((row) => isOld(row.created_at)).map((row) => [row.id, row])), ids = [...notes.keys()];
  for (let i = 0; i < ids.length; i += 500) {
    const batch = ids.slice(i, i + 500);
    for (const { id, content } of sqlite.query(ftsContentIn(batch.length)).all(...batch) as { id: string; content: string | null }[]) {
      const first = firstWords(sqlite, id, content && withoutExpansions(content)), { created_at: born, at } = notes.get(id)!;
      if (first) yield { hash: first[0], born, at };
    }
  }
}

function* rowsWhere(sqlite: Database, column: 'id' | 'source_file', values: string[]): Generator<Row> {
  for (let i = 0; i < values.length; i += 500) {
    const batch = values.slice(i, i + 500);
    yield* sqlite.query(`SELECT rowid AS at, id, source_file, tenant_id, created_by, created_at, indexed_at, project FROM oracle_documents WHERE ${column} IN (${batch.map(() => '?').join(',')})`).all(...batch) as Row[];
  }
}
