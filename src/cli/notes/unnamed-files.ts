/**
 * Files in the shared folders that no row and no trace speaks for, with the text of a private note in them: the note's file under a new
 * name, or a second copy of it. Nothing but the words says so, so the words are asked. Reads only.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { idInFile, noteOfText, olderThan } from '@/indexer/file-evidence.ts';
import { indexableBody } from '@/indexer/frontmatter.ts';
import { noteIn, type PrivateNote } from '@/indexer/private-note-copies.ts';
import { onlyItsId, wordsReader } from '@/indexer/note-and-row.ts';
import { writesNoFile, type IdRow } from '@/indexer/index-copy.ts';
import { fileReader, projectPlaces, type RowOfFile } from '@/indexer/row-source.ts';
import { squeezed } from '@/indexer/same-words.ts';
import { storedBefore } from '@/indexer/note-words.ts';
import { madeOfItsFile } from '@/indexer/true-to-file.ts';
import { privateNotes, type StrayAsk } from './strays.ts';
import { wroteIt } from './traces.ts';

/**
 * `same`: the file of the note under another name, with exactly its text, or its id and something of the note. `unsure`: nearly all of the note, whatever else is there, or only its id; or such a text
 * in a file that was never the note's: a hand-off, which is the caller's text, head and all, or one with the id of another note. `quotes`: some of its words.
 */
export interface Unnamed { file: string; space: string; how: 'same' | 'unsure' | 'quotes'; note: PrivateNote }

const FOLDERS = ['ψ/memory', 'ψ/inbox', 'ψ/writing', 'ψ/lab'], HANDOFFS = 'ψ/inbox/handoff/';
const MAX_BYTES = 2 * 1024 * 1024;

/** The markdown files of the shared folders, as a `source_file` spells them. A space's own folder is not one. */
export function sharedFiles(root: string): string[] {
  return FOLDERS.flatMap((folder) => { try {
    return (fs.readdirSync(path.join(root, folder), { recursive: true }) as string[]).filter((name) => name.endsWith('.md')).map((name) => `${folder}/${name.split(path.sep).join('/')}`).filter((name) => !/(^|\/)tenants\//.test(name));
  } catch { return []; } }).sort();
}

/** `ask`: what the search for copies asks (strays.ts). A file with a row of its own is judged by that row, one an earlier move took out by the journal. A row that was brought to its name, or posted under it, is none. */
export function unnamedFor(sqlite: Database, ask: StrayAsk): Unnamed[] {
  const rows = sqlite.query('SELECT id, source_file, tenant_id, created_by, project, indexed_at FROM oracle_documents WHERE source_file = ?'), isOld = storedBefore(sqlite, ask.root);
  const { elsewhere, has, filesOf } = fileReader(sqlite, [ask.root, ask.vaultRoot], projectPlaces(ask.root)), isIts = (row: RowOfFile & IdRow & { indexed_at: number }, at: string) => !writesNoFile(row) && (isOld(row.indexed_at) || madeOfItsFile(sqlite, row.id) || has(at, row));
  return unnamedPrivate(sqlite, ask.root, privateNotes(sqlite, ask), (file) => {
    const at = path.resolve(ask.root, file);
    return wroteIt(ask.traces.get(file), at) || (rows.all(file) as Array<RowOfFile & IdRow & { indexed_at: number }>).some((row) => filesOf(row).includes(at) && elsewhere(row) !== 'sure' && isIts(row, at));
  });
}

function unnamedPrivate(sqlite: Database, root: string, notes: PrivateNote[], named: (file: string) => boolean): Unnamed[] {
  const out: Unnamed[] = [], withRow = notes.filter((note) => note.ids.length);
  const names = new Set(notes.flatMap((note) => note.names)), onlyId = onlyItsId(wordsReader(sqlite), [root]);
  if (!withRow.length) return out;
  let whose: ReturnType<typeof noteOfText<PrivateNote>> | null = null, near: ReturnType<typeof noteIn> | null = null;
  for (const file of sharedFiles(root)) {
    if (names.has(file) || named(file)) continue;
    const at = path.resolve(root, file);
    let text: string;
    try { const stat = fs.lstatSync(at); if (!stat.isFile() || stat.size > MAX_BYTES) continue; text = fs.readFileSync(at, 'utf-8'); } catch { continue; } // nobody can read it here
    const older = (note: PrivateNote) => olderThan(at, note.born); // it was there before the note
    const id = idInFile(at), same = (whose ??= noteOfText(sqlite, withRow))(text), byId = !!same && !!id && same.ids.includes(id), isIts = !file.startsWith(HANDOFFS) && (byId || !id);
    // A few words are anybody's: that somebody else wrote the same ones is as likely. Not with the id of the note over them.
    if (same && !older(same)) { out.push({ file, space: same.space, how: !byId && squeezed(indexableBody(text)).length < 40 ? 'quotes' : isIts && !(byId && onlyId(same, at)) ? 'same' : 'unsure', note: same }); continue; }
    const said = (near ??= noteIn(sqlite, withRow))(indexableBody(text)).filter(({ note }) => !older(note));
    const best = said.find(({ how }) => how === 'unsure') ?? said[0];
    if (best) out.push({ file, space: best.note.space, how: best.how, note: best.note });
  }
  return out;
}
