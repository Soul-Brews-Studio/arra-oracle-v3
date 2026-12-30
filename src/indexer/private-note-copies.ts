/**
 * The rows other spaces hold of a private note under ANOTHER name than the note's own row has. An older index run read the
 * same file through a link, out of the vault repo, as a hub's file (`hub:<name>/ψ/…`) or as a mined folder (`mine/<dir>/…`),
 * and stored it under the path it saw. So a copy is looked for by the end of its path and by its id (`<note id>_<n>`,
 * `<note id>__chunk_<n>`), and by the text alone (text-anchors.ts), because the setting that gave the path may be gone and a file
 * may have been renamed. Then its words decide. Three answers:
 *
 * - sure: the words are the note's, and the id or the path is too, or the row holds (nearly) the whole note. The move takes it out.
 * - unsure: the id or the path is the note's and the words are not, or cannot be read; or it has some words of the note and no source
 *   of its own to show for them (row-source.ts). Closed to everybody (closed-notes.ts), counted.
 * - quotes: some words of the note under a name of its own, with a source of its own. A private note may quote a public page, so the row stays as it is, and
 *   is counted: a person looks.
 * One helper for the move, its count in /api/health and the index run. It reads the row table once, whatever the number of notes.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { withoutExpansions } from '../search/acronyms.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { anchorsOf } from './text-anchors.ts';
import { hasFirstWords, noteOfText } from './file-evidence.ts';
import { firstText, storedText } from './note-words.ts';
import { FOUND_ROW, known, wordsReader, type FoundRow, type Known, type Where } from './note-and-row.ts';
import { realOf, sourceReader } from './row-source.ts';
import { compare, nothingOf, sameWords, shareIn, squeezed, WHOLE } from './same-words.ts';
import { isIndexCopy, noteIdsOf, partOfPrivateNote, type IdRow } from './index-copy.ts';

export interface PrivateNote {
  space: string;
  /** The ids of its rows; a trace's file has none. */
  ids: string[];
  /** Every name its file has or had: the row's, a trace's, the one before the move. */
  names: string[];
  /** Where its file is now, when it is there. */
  file?: string | null;
  born: number;
  /** From before the private spaces had folders of their own: only then its words alone say that something is a copy of it (note-words.ts). */
  old: boolean;
  /** Whose the file is is not certain (another space's trace names it too): no copy of it is either. */
  doubt?: boolean;
}
export interface Found { space: string; row: FoundRow; /** The file the row is of, when that does not lie in the notes root: a page in a project folder or in the vault. */ at?: string;
  /** That file has no line of the note any more, or the row is not of it: the row is closed and the file is not, so an index run can give it other rows. */ onlyRow?: boolean }
export interface Copies { /** Copies, by the space of the note. */ sure: Found[]; /** Its id or path is that of a private note, its words are not, or cannot be read. */ unsure: Found[]; /** Only words in common. */ quotes: Found[];
  /** Ids of the other rows an index run made of the files elsewhere that `sure` and `unsure` name (`at`). */ along: string[] }

const base = (file: string) => path.posix.basename(file);
/** `ψ/…` of a path with a ψ in it. */
const tail = (file: string) => { const at = file.lastIndexOf('ψ/'); return at < 0 ? null : file.slice(at); };
/** The ids a row's id can be a part of: without the `<space>:` an index run of a named space adds, the section and the chunk. */
function wholes(row: IdRow): string[] {
  const prefix = `${(row.tenant_id ?? '').toLowerCase()}:`;
  const bare = prefix !== ':' && row.id.toLowerCase().startsWith(prefix) ? row.id.slice(prefix.length) : row.id;
  const whole = bare.replace(/__chunk_\d+$/, '');
  return [...new Set([bare, whole, whole.replace(/_\d+$/, '')])];
}
/** Of a text, the notes that may have it. */
function marksOf(notes: PrivateNote[], wordsOf: (note: PrivateNote) => string[]): (text: string) => Set<PrivateNote> {
  const marks = new Map<number, Set<PrivateNote>>();
  for (const note of notes) for (const text of wordsOf(note)) for (const mark of anchorsOf(text)) marks.set(mark, (marks.get(mark) ?? new Set()).add(note));
  return (text) => new Set([...anchorsOf(squeezed(text))].flatMap((mark) => [...marks.get(mark) ?? []]));
}

/** How much of a private note is in this text, and how much of the text that is: for a file no row and no trace names. */
export function noteIn(sqlite: Database, notes: PrivateNote[]): (text: string) => Array<{ note: PrivateNote; how: 'unsure' | 'quotes' }> {
  const { wordsOf, givenOf } = wordsReader(sqlite), nearOf = marksOf(notes.filter((note) => note.old), wordsOf);
  return (stored) => [...nearOf(withoutExpansions(stored))].flatMap((note) => {
    const { shared, size } = compare(withoutExpansions(stored), wordsOf(note)), share = shareIn([withoutExpansions(stored)], givenOf(note)), part = shared / Math.max(1, size);
    const how = share >= WHOLE ? 'unsure' as const : shared >= 40 && (part >= WHOLE || share >= 0.5) ? 'quotes' as const : null;
    return how ? [{ note, how }] : [];
  });
}

/** For text that has no row (a vector): is it named after a private note, or all its words? Nobody else can claim it. */
export function noteFinder(sqlite: Database, notes: PrivateNote[]): (id: string, text: string) => boolean {
  const ids = new Set(notes.flatMap((note) => [...note.ids, ...note.names.flatMap(noteIdsOf)]));
  const { wordsOf } = wordsReader(sqlite), nearOf = marksOf(notes.filter((note) => note.old), wordsOf);
  return (id, stored) => {
    if (wholes({ id, source_file: '', tenant_id: null, created_by: null }).some((whole) => ids.has(whole))) return true;
    const text = withoutExpansions(stored);
    return squeezed(text).length >= 40 && [...nearOf(text)].some((note) => sameWords(text, wordsOf(note)) === 'all');
  };
}

/** The id or the path says it: the same `ψ/…` path, a dated file name, the id of the note or a part of it, or one file under two names. */
function likes(row: FoundRow, note: PrivateNote, { filesOf, isFileOf }: Known): boolean {
  const DATED = /^\d{4}-\d{2}-\d{2}_/;
  return note.names.some((name) => (tail(name) !== null && tail(name) === tail(row.source_file)) || (DATED.test(base(name)) && base(name) === base(row.source_file)))
    || wholes(row).some((id) => note.ids.includes(id) || note.names.some((name) => noteIdsOf(name).slice(0, 2).includes(id) && DATED.test(base(name)))) || filesOf(row).some(isFileOf(note));
}

type How = 'quotes' | 'unsure' | 'sure';
const STRONGER: Array<How | undefined> = [undefined, 'quotes', 'unsure', 'sure'];
type Say = (how: How, note: PrivateNote, row: FoundRow) => void;

export function copiesElsewhere(sqlite: Database, notes: PrivateNote[], where: Where): Copies {
  const out: Copies = { sure: [], unsure: [], quotes: [], along: [] };
  const byName = new Map<string, PrivateNote[]>(), byId = new Map<string, PrivateNote[]>();
  const put = (map: Map<string, PrivateNote[]>, key: string, note: PrivateNote) => { const known = map.get(key); if (!known) map.set(key, [note]); else if (!known.includes(note)) known.push(note); };
  for (const note of notes) {
    for (const name of note.names) { put(byName, base(name), note); for (const id of noteIdsOf(name).slice(0, 2)) put(byId, id, note); }
    for (const id of note.ids) put(byId, id, note);
  }
  if (!notes.length) return out;
  const of = known(sqlite, where), candidates: Array<{ row: FoundRow; notes: PrivateNote[] }> = [], byWords: Asked[] = [], partOf = partOfPrivateNote(sqlite), byRun = (row: FoundRow) => isIndexCopy(row) || partOf(row);
  const sort = (row: FoundRow) => {
    const space = canonicalSpaceId(row.tenant_id ?? 'default');
    if (where.onlySpace !== undefined && space !== where.onlySpace) return;
    const near = new Set([...byName.get(base(row.source_file)) ?? [], ...wholes(row).flatMap((id) => byId.get(id) ?? [])]);
    const theirs = [...near].filter((note) => note.space !== space && !note.ids.includes(row.id) && !of.his(row, note) && likes(row, note, of));
    if (theirs.length) candidates.push({ row, notes: theirs }); else if (byRun(row)) byWords.push({ row, named: [] });
  };
  if (where.coming) where.coming.forEach(sort); // a run asks about the rows it is about to store; those there are of the same files are looked up by name (note-and-row.ts)
  else for (const row of sqlite.query(`SELECT ${FOUND_ROW} FROM oracle_documents`).iterate() as Iterable<FoundRow>) sort({ ...row, replaced: of.replaced(row) });
  const said = new Map<string, { how: How; found: Found }>(), say: Say = (how, note, row) => {
    if (STRONGER.indexOf(how) > STRONGER.indexOf(said.get(row.id)?.how)) said.set(row.id, { how, found: { space: note.space, row, onlyRow: !of.ofItsFile(row) || of.onlyRow(row, note) } });
  };
  for (const { row, notes: near } of candidates) {
    if (of.written(row)) continue; // a tool of this space wrote a note there: the rows of that file are its own
    const named: PrivateNote[] = [];
    for (const note of near) {
      const is = verdict(sqlite, row, note, of);
      if (is === 'words') named.push(note);
      else if (is !== 'other') say(is === 'copy' && (!note.doubt || ofTheRow(sqlite, row, note, of.firstOf(note))) ? 'sure' : 'unsure', note, row);
    }
    if (named.length) byWords.push({ row, named });
  }
  judgeWords(sqlite, notes, byWords, of, byRun, say);
  for (const { how, found } of said.values()) out[how].push(found);
  const home = where.coming ? null : where.roots[0], along = new Map<string, string[]>();
  for (const found of [...out.sure, ...out.unsure]) {
    const at = of.fileOf(found.row)?.at;
    if (!at || !of.ofItsFile(found.row) || (home && at === realOf(path.resolve(home, found.row.source_file)))) continue;
    found.at = at;
    const old = of.replaced(found.row), key = `${of.keyOf(found.row)}\0${old}`; // what an edit left behind says nothing about the rows of now
    if (!along.has(key)) along.set(key, of.along(found.row).filter((row) => byRun(row) && of.replaced(row) === old).map(({ id }) => id));
  }
  const named = new Set([...out.sure, ...out.unsure].map(({ row }) => row.id));
  out.along = [...along.values()].flat().filter((id) => !named.has(id));
  return out;
}

const wordsOfRow = (sqlite: Database, row: FoundRow) => row.text ?? storedText(sqlite, row.id) ?? '';

/**
 * Neither the path nor the id says it, or only the name does, of a page with a file of its own (`named`): the words do. The row was made after the note, and this space
 * has no note of its own on that file. A chunk is a small part of a note: all rows of its file count together, or the file's own text when that has more, as after its
 * owner took one of the rows away. A file that can be read here has its own rules (other-space-notes.ts): it is not taken out. Nor are some rows of a file without the
 * others: what is left would have too little of the note to stay closed. An edit gives a file other rows and leaves the replaced ones: they hold its words a second time.
 * A page with a whole note is closed however much else it says: each row with `much` of the note. Less than 40 letters are anybody's words: a note that short closes only a row it is half of.
 */
interface Asked { row: FoundRow; /** The notes it has the name of. */ named: PrivateNote[] }
interface Shared { /** The rows the file has. */ now: string[]; /** Those it had. */ before: string[]; rows: Array<{ row: FoundRow; is: 'all' | 'some' | 'none'; much: boolean; lines: string[] }> }
function judgeWords(sqlite: Database, notes: PrivateNote[], rows: Asked[], of: Known, byRun: (row: FoundRow) => boolean, say: Say): void {
  const { wordsOf, givenOf, firstOf, filesOf, isFileOf, keyOf, along, written, there, sources, replaced, textOf } = of;
  if (!rows.length) return;
  const asked = notes.filter((note) => note.old && note.ids.length && firstOf(note) !== null), nearOf = marksOf(asked, wordsOf), byFile = new Map<string, Map<PrivateNote, Shared>>();
  for (const { row, named } of rows) {
    const text = wordsOfRow(sqlite, row), space = canonicalSpaceId(row.tenant_id ?? 'default');
    for (const note of new Set([...named, ...squeezed(text).length < 40 ? [] : nearOf(text)])) {
      if (note.space === space || written(row) || there(row, note)) continue;
      const { is, shared, size, lines } = compare(text, wordsOf(note)), much = is === 'all' || shared >= Math.max(1, size) / 2 || (shared >= 20 && givenOf(note).some((given) => given.size >= 40));
      if (is === 'none' && !much && !named.includes(note)) continue;
      const key = keyOf(row), ofFile = byFile.get(key) ?? new Map<PrivateNote, Shared>(), seen = ofFile.get(note) ?? { now: [], before: [], rows: [] };
      seen[row.replaced ? 'before' : 'now'].push(text); seen.rows.push({ row, is, much, lines });
      ofFile.set(note, seen); byFile.set(key, ofFile);
    }
  }
  const shown = sourceReader(sqlite);
  const allOf = (row: FoundRow) => along(row).filter((other) => byRun(other) && replaced(other) === replaced(row));
  for (const ofFile of byFile.values()) for (const [note, { now, before, rows: made }] of ofFile) {
    const own = made.some(({ row }) => filesOf(row).some((file) => !isFileOf(note)(file))), has = Math.max(shareIn(now, givenOf(note)), shareIn([textOf(made[0]!.row)], givenOf(note))), had = shareIn(before, givenOf(note));
    for (const { row, is, much, lines } of made) {
      const share = row.replaced ? Math.max(has, had) : has, whole = share >= WHOLE;
      const sure = whole && is === 'all' && !own && !note.doubt && allOf(row).every((other) => sameWords(wordsOfRow(sqlite, other), wordsOf(note)) === 'all');
      const how = sure ? 'sure' : whole && much ? 'unsure' : is !== 'all' && share < 0.5 ? null : shown(row, sources(row, lines), isFileOf(note)) ? 'quotes' : 'unsure';
      if (how) for (const one of sure ? allOf(row) : [row]) say(how, note, one);
    }
  }
  for (const { note, row } of byFirstWords(sqlite, asked, rows.map(({ row }) => row), of)) say('unsure', note, row);
}

/**
 * A caller changed the words of a note's row, and its file is gone or edited: of its first words only a hash is left (note-words.ts), which says
 * nothing about a part of them. So a row's file is asked as a whole, and the row's own text.
 */
function byFirstWords(sqlite: Database, asked: PrivateNote[], rows: FoundRow[], { filesOf, written, there }: Known): Array<{ note: PrivateNote; row: FoundRow }> {
  const out: Array<{ note: PrivateNote; row: FoundRow }> = [], textOf = (file: string) => { try { return fs.readFileSync(file, 'utf-8'); } catch { return null; } };
  const lost = asked.filter((note) => note.ids.some((id) => firstText(sqlite, id) === null) && !(note.file && hasFirstWords(sqlite, textOf(note.file) ?? '', note.ids)));
  if (!lost.length) return out;
  const whose = noteOfText(sqlite, lost), known = new Map<string, PrivateNote | undefined>();
  for (const row of rows) {
    const files = filesOf(row);
    for (const file of files) if (!known.has(file)) known.set(file, whose(textOf(file) ?? ''));
    const note = files.map((file) => known.get(file)).find(Boolean) ?? whose(wordsOfRow(sqlite, row));
    if (note && note.space !== canonicalSpaceId(row.tenant_id ?? 'default') && !written(row) && !there(row, note)) out.push({ note, row });
  }
  return out;
}

/** The note's file is in doubt (edited by hand), the text its own row holds is not: a later copy with only these words is the note's. */
function ofTheRow(sqlite: Database, row: FoundRow, note: PrivateNote, first: number | null): boolean {
  const text = wordsOfRow(sqlite, row);
  return first !== null && row.at > first && squeezed(text).length >= 40 && sameWords(text, note.ids.map((id) => squeezed(firstText(sqlite, id) ?? '')).filter(Boolean)) === 'all';
}

/** For a row that has the id or the path of the note. `words`: of a page that lies elsewhere and has the row's words. Its name says nothing more: one day and one first line make it. */
function verdict(sqlite: Database, row: FoundRow, note: PrivateNote, { wordsOf, givenOf, allKnown, firstOf, filesOf, isFileOf, onlyId, isPlaceOf, there, has }: Known): 'copy' | 'unsure' | 'other' | 'words' {
  if (!isIndexCopy(row, note.ids) && !partOfPrivateNote(sqlite)(row)) return 'other';
  if (row.at < (firstOf(note) ?? 0)) return 'other'; // in the index of this space before the note, however often it was stored again: its own
  const text = wordsOfRow(sqlite, row), words = wordsOf(note), files = filesOf(row), others = files.filter((file) => !isFileOf(note)(file)), one = others.length < files.length;
  const elsewhere = others.filter((file) => !isPlaceOf(note)(file)), its = others.some((file) => has(file, row));
  if (allKnown(note) && elsewhere.some((file) => has(file, row))) return 'words';
  if (elsewhere.length || its) {
    // A page of its own is there: the row is not taken out, whatever words the page has by now. That it was made of the page is not certain when it names the note's file as well, which may have had
    // these words between two edits. When it is, and no line of the note is in the row, only the name is the same.
    const ofPage = its || !(one || note.names.includes(row.source_file));
    if (ofPage && allKnown(note) && nothingOf(text, givenOf(note))) return 'other';
    return ofPage && there(row, note) ? 'other' : 'unsure';
  }
  // One file. A row that names a project may be of a page there that is gone and had this name: then only the words can say that it was made of the note's.
  if (one) return files.some(onlyId(note)) || (row.project && !files.some((file) => has(file, row)) && sameWords(text, words) !== 'all') ? 'unsure' : 'copy';
  if (there(row, note)) return 'other';
  if (!words.length && !note.ids.length && !files.length && note.names.includes(row.source_file)) return 'copy'; // a trace's file that is gone: what a run made of it is all there is
  return squeezed(text) && words.length && sameWords(text, words) === 'all' ? 'copy' : 'unsure';
}
