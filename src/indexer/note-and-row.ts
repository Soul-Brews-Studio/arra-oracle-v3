/**
 * What the search for copies (private-note-copies.ts) asks about a private note and a row, each looked up once: the words of the note, the place of its first
 * row, the files the row may be made of, and whether the row or its file was there before the note.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { withoutExpansions } from '../search/acronyms.ts';
import { hasFirstWords, idInFile, isTextOf, olderThan, SLACK_MS } from './file-evidence.ts';
import { parseFrontmatterString, stripFrontmatter } from './frontmatter.ts';
import { isIndexCopy, partOfPrivateNote, readElsewhere, underItsName, writesNoFile, type IdRow } from './index-copy.ts';
import { byCallers, firstText, storedBefore } from './note-words.ts';
import { psiOf } from './notes-place.ts';
import type { PrivateNote } from './private-note-copies.ts';
import { REINDEX_REASON } from './reasons.ts';
import { fileReader, filesOfRow, realOf, type FileOfRow, type RowOfFile, type Roots } from './row-source.ts';
import { givenWords, nothingOf, shareIn, squeezed, WHOLE, type Given } from './same-words.ts';
import { madeOfItsFile } from './true-to-file.ts';

export type FoundRow = IdRow & RowOfFile & { indexed_at: number; at: number; /** An index run made other rows of this file since. */ replaced?: unknown };
/** The columns of one. Only what a run left behind when an edit gave the file other rows counts as replaced: a mark its owner set, or the one for a duplicate, says nothing of the file. */
export const FOUND_ROW = `rowid AS at, id, source_file, tenant_id, created_by, indexed_at, project, superseded_reason = '${REINDEX_REASON}' AS replaced`;
export interface Where {
  /** The notes root first, then the vault, and the folder a run reads. */
  roots: Roots;
  /** Where the folders of projects lie (row-source.ts). */
  projects: string[];
  onlySpace?: string;
  /** Rows an index run of another folder than the notes root is about to store: judged as if they were there. */
  coming?: FoundRow[];
}
export interface Known {
  /** From its rows as they were stored and from its file. Not the words of the file's head: a caller chooses some of them (why the note was replaced). */
  wordsOf: (note: PrivateNote) => string[];
  /** The same without what a tool wrote around them: how much of the note a text has is measured on these. */
  givenOf: (note: PrivateNote) => Given[];
  /** Nobody changed the words of its rows since they were stored, or its file still has the first ones. What a trace found has no row: nobody can say what its file said at first. */
  allKnown: (note: PrivateNote) => boolean;
  /** The place of its first row: a row keeps it however often it is stored again. Null: it has no row (a trace's file). */
  firstOf: (note: PrivateNote) => number | null;
  /** The file is the note's own, or one that has its id in the head. */
  isFileOf: (note: PrivateNote) => (file: string) => boolean;
  /** Of such a file: nothing but the id says it (`onlyItsId`). */
  onlyId: (note: PrivateNote) => (file: string) => boolean;
  /** The files the row may be made of, and the one it is of. */
  filesOf: (row: FoundRow) => string[];
  /** The file lies where the note's row says, also behind a link: edited by hand, or put there by somebody else. */
  isPlaceOf: (note: PrivateNote) => (file: string) => boolean;
  fileOf: (row: FoundRow) => FileOfRow | null;
  /** What that file says now, or the one in a folder that was mined, without the head. '' when none is there. */
  textOf: (row: FoundRow) => string;
  has: (file: string, row: FoundRow) => boolean;
  /** An index run gave the row's file other rows since, or is about to. */
  replaced: (row: FoundRow) => boolean;
  /**
   * What is found in the row counts for the file it names and for the other rows of that. A caller can post a row under any name and any id, bring one of his to another file and give it
   * words of that: such a row counts for itself alone. One a run made, and only its words or its concepts were changed, counts as long as the file has its words. What was stored before
   * the private spaces had folders of their own is believed.
   */
  ofItsFile: (row: FoundRow) => boolean;
  /** The row's file is there, is not the note's, and has no line of the note any more. False when nobody knows all words the note had. */
  onlyRow: (row: FoundRow, note: PrivateNote) => boolean;
  /** One file as one space stored it, and the rows it has of it. A row that is not of the file it names is by itself. */
  keyOf: (row: FoundRow) => string;
  along: (row: FoundRow) => FoundRow[];
  /** The row is a tool's own, or a tool of its space wrote a note into that file, not only pointed one at it. */
  written: (row: FoundRow) => boolean;
  /** A caller wrote what the row says, when it was open and the note private already: his, like a note he posts (note-words.ts). */
  his: (row: FoundRow, note: PrivateNote) => boolean;
  /** That, or the row was there before the note, or its file was: whatever rows an edit gives a file, they are its owner's. On the note's own path only the row counts. */
  there: (row: FoundRow, note: PrivateNote) => boolean;
  /** The files that can show where these lines of the row are from. */
  sources: (row: FoundRow, lines: string[]) => string[];
}

/** Each thing is asked once. */
const once = <K, T>(ask: (key: K) => T) => { const seen = new Map<K, T>(); return (key: K): T => { if (!seen.has(key)) seen.set(key, ask(key)); return seen.get(key)!; }; };

export function known(sqlite: Database, { roots, projects, coming = [] }: Where): Known {
  const { textIn, has, filesOf, fileOf, minedOf, elsewhere } = fileReader(sqlite, roots, projects), idIn = once(idInFile), firstOf = firstRows(sqlite), partOf = partOfPrivateNote(sqlite), soon = new Set(coming.map(({ id }) => id)), soonOn = new Set(coming.map((row) => row.source_file));
  const onFile = sqlite.query(`SELECT ${FOUND_ROW} FROM oracle_documents WHERE source_file = ?`);
  const rowsOn = once((file: string) => [...(onFile.all(file) as FoundRow[]).filter(({ id }) => !soon.has(id)), ...coming.filter((row) => row.source_file === file)]);
  const isFileOf: Known['isFileOf'] = (note) => (file) => (!!note.file && sameFile(file, note.file)) || note.ids.includes(idIn(file) ?? '');
  const isOld = storedBefore(sqlite, roots[0] ?? undefined), byRow = (ask: (row: FoundRow) => boolean) => { const seen = new Map<string, boolean>(); return (row: FoundRow) => { if (!seen.has(row.id)) seen.set(row.id, ask(row)); return seen.get(row.id)!; }; };
  const ofRun = byRow((row) => soon.has(row.id) || (!writesNoFile(row) && isOld(row.indexed_at)) || madeOfItsFile(sqlite, row.id) || readElsewhere(row));
  const ofItsFile = byRow((row) => ofRun(row) || (underItsName(sqlite, row) && filesOf(row).some((file) => has(file, row))));
  const callers = byCallers(sqlite), his: Known['his'] = (row, note) => !soon.has(row.id) && callers.wrote(row.id, note.space);
  const place = (row: FoundRow) => { const file = fileOf(row); return [canonicalSpaceId(row.tenant_id ?? 'default'), file?.at, file && !file.sure && !file.only ? '?' : '', row.source_file].join('\0'); };
  const beside = (row: FoundRow) => { const key = place(row); return rowsOn(row.source_file).filter((other) => place(other) === key); };
  const keyOf: Known['keyOf'] = (row) => (ofItsFile(row) ? place(row) : `\0${row.id}`), along: Known['along'] = (row) => (ofItsFile(row) ? beside(row) : [row]);
  const near = (row: FoundRow) => filesOfRow({ id: row.id, source_file: row.source_file }, roots);
  const itsPath = (row: FoundRow, note: PrivateNote) => (note.names.includes(row.source_file) || rowsOn(row.source_file).some(({ id }) => note.ids.includes(id))) && elsewhere(row) !== 'sure';
  const byTool = (row: FoundRow) => !isIndexCopy(row) && !partOf(row);
  // A tool wrote its note there before a run read it: into the file that is there now, or, when that is gone, nobody touched the note since. One that was brought there says nothing.
  const wrote = (note: FoundRow, row: FoundRow) => { const its = fileOf(note); return note.at < row.at && (its ? madeOfItsFile(sqlite, note.id) || isText(its.at, note.id) : note.indexed_at <= row.indexed_at); };
  const isText = (file: string, id: string) => { try { return isTextOf(sqlite, file, [id]); } catch { return false; } };
  const { wordsOf, givenOf, allKnown } = wordsReader(sqlite), body = once(bodyOf), onlyId = onlyItsId({ givenOf, allKnown }, roots.slice(0, 2)), sourceOf = sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?');
  const placesOf = once((note: PrivateNote) => new Set([...note.names, ...note.ids.flatMap((id) => (sourceOf.all(id) as Array<{ f: string }>).map(({ f }) => f))].flatMap((name) => roots.flatMap((root) => (root ? [realOf(path.resolve(root, name))] : [])))));
  let again: Set<string> | null = null;
  return {
    wordsOf, givenOf, allKnown, firstOf, isFileOf, onlyId: (note) => (file) => !(note.file && sameFile(file, note.file)) && onlyId(note, file), filesOf, fileOf, has, keyOf, along, ofItsFile, his,
    isPlaceOf: (note) => (file) => placesOf(note).has(realOf(file)),
    textOf: (row) => body(fileOf(row)?.at ?? minedOf(row) ?? ''),
    replaced: (row) => !!row.replaced || (soonOn.has(row.source_file) && !soon.has(row.id) && (again ??= new Set(coming.map(place))).has(place(row))),
    onlyRow: (row, note) => {
      const its = fileOf(row);
      return its !== null && !isFileOf(note)(its.at) && body(its.at) !== '' && allKnown(note) && nothingOf(body(its.at), givenOf(note));
    },
    written: byRow((row) => byTool(row) || beside(row).some((other) => byTool(other) && !writesNoFile(other) && wrote(other, row))),
    there: (row, note) => {
      if (his(row, note)) return true;
      const first = firstOf(note) ?? 0;
      if (row.at < first || row.indexed_at < note.born - SLACK_MS || (!itsPath(row, note) && along(row).some((other) => other.at < first && (ofRun(other) || underItsName(sqlite, other))))) return true;
      // When a note that is not old was made may be when its row was made again: then no copy elsewhere is older for that.
      return (note.old ? filesOf(row) : near(row)).some((file) => older(file, note.born) && has(file, row));
    },
    // Elsewhere a name alone says little: a page of a project and one in the notes folder may have the same.
    sources: (row, lines) => { const at = new Set(near(row)); return filesOf(row).filter((file) => at.has(file) || lines.every((line) => textIn(file).includes(line))); },
  };
}

const bodyOf = (file: string) => { try { return withoutExpansions(stripFrontmatter(fs.readFileSync(file, 'utf-8'))); } catch { return ''; } }; // no file there

/** The texts of a note: its rows' as they were stored, and its file's. */
export function wordsReader(sqlite: Database): Pick<Known, 'wordsOf' | 'givenOf' | 'allKnown'> {
  const texts = once((note: PrivateNote) => [...note.ids.map((id) => firstText(sqlite, id) ?? ''), note.file ? bodyOf(note.file) : '']), wordsOf = once((note: PrivateNote) => texts(note).map(squeezed).filter(Boolean));
  const inFile = (note: PrivateNote, id: string) => { try { return !!note.file && hasFirstWords(sqlite, fs.readFileSync(note.file, 'utf-8'), [id]); } catch { return false; } }; // no file there
  return { wordsOf, givenOf: once((note) => texts(note).map(givenWords).filter(({ size }) => size > 0)), allKnown: once((note) => note.ids.length > 0 && wordsOf(note).length > 0 && note.ids.every((id) => firstText(sqlite, id) !== null || inFile(note, id))) };
}

/**
 * Of a file with the id of a note in its head: it has no line of the note, and lies in the folder of a project or under another name than the note's. Somebody wrote the
 * note anew, or began a page of his own as a copy of it, head and all: nobody can tell. So it is closed and counted, and never moved. `roots`: where the server keeps its notes.
 */
export const onlyItsId = ({ givenOf, allKnown }: Pick<Known, 'givenOf' | 'allKnown'>, roots: Roots) => (note: PrivateNote, file: string): boolean =>
  allKnown(note) && otherWords(file, givenOf(note)) && !note.names.some((name) => isNamed(file, name, roots));
/** The file has words, and nothing of these notes. Its title was copied as well: that is the first line of a note, and may be the whole of a short one. */
function otherWords(file: string, notes: Given[]): boolean {
  const text = bodyOf(file);
  return text.trim() !== '' && nothingOf(text, notes) && shareIn([titleOf(file)], notes) < WHOLE;
}
const titleOf = (file: string) => { try { return parseFrontmatterString(fs.readFileSync(file, 'utf-8'), ['title']) ?? ''; } catch { return ''; } };
/** The file has this name and lies among the notes of the server, whatever folder it is in there. */
const isNamed = (file: string, name: string, roots: Roots): boolean => path.basename(file) === path.basename(name) && roots.some((root) => !!root && realOf(file).startsWith(psiOf(root) + path.sep));

function firstRows(sqlite: Database): Known['firstOf'] {
  const at = sqlite.query('SELECT rowid AS at FROM oracle_documents WHERE id = ?');
  return once((note) => { const all = note.ids.flatMap((id) => (at.all(id) as Array<{ at: number }>).map((row) => row.at)); return all.length ? Math.min(...all) : null; });
}

const older = (file: string, born: number) => { try { return olderThan(file, born); } catch { return false; } }; // no file there

function sameFile(a: string, b: string): boolean {
  try { const one = fs.statSync(a), two = fs.statSync(b); return one.dev === two.dev && one.ino === two.ino; } catch { return false; }
}
