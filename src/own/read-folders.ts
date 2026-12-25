/**
 * Reads what is new in the folders, each time arra is asked something: a file that is new or changed is read, a note whose file is gone is put aside, one whose
 * file only moved goes along, and everything else costs one look at its stamp (look-at.ts). Nothing watches and nothing runs in between.
 *
 * What was read is written down after each portion, so a long reading that is stopped, by whatever, goes on where it was.
 */
import fs from 'node:fs';
import path from 'node:path';
import { db, sqlite } from '@/db/index.ts';
import { contentVersion, mineFolder } from '@/indexer/mine.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { REPO_ROOT } from '@/config.ts';
import { quietly } from './app.ts';
import { folders, nameOf } from './folders.ts';
import type { LeftOut, Why } from './left-out.ts';
import { lookAt, type Look } from './look-at.ts';
import { keepSeen } from './looks.ts';
import { dropVectors, oweVectors } from './meaning.ts';
import { putAside } from './put-aside.ts';
import { readNote } from './read-note.ts';
import { isOfAnotherSpace } from './stays.ts';

export interface ReadFolder {
  folder: string;
  /** How many notes are known from it. */
  files: number;
  /** Files with new words, read now. */
  fresh: number;
  /** Files that have another place now and the words they had: how many, and the first of them. */
  moved: number; movedOne?: { from: string; to: string };
  /** Notes whose file is not there any more, and where the words of the first one were put aside. */
  gone: number; aside?: string;
  /** More than half of its files are not there: so many, and their notes were kept. -1: the folder itself is not there, or may not be opened. */
  away?: number;
  /** What is not read there and why. All of it only after a whole look. */
  left: LeftOut;
  /** Of these, what was not left out the last time. */
  news: LeftOut;
  /** Files that do not say in which alphabet they are written: it was guessed. */
  guessed: string[];
}

export interface HowToRead { thorough?: boolean; /** How far a long reading is. */ show?: (line: string) => void }

const PORTION = 400, JUST_NOW = 2000;
interface Piece { id: string; version: number; at: number; used: number; last: number | null }
const PIECES = `SELECT id, updated_at AS version, indexed_at AS at, usage_count AS used, last_accessed_at AS last FROM oracle_documents
  WHERE source_file = ?1 AND created_by = ?2`;
/** The rows of one note: `mine` for a file that was read here, `oracle_learn` for one that an agent's tool wrote and stored by itself. */
const piecesOf = (source: string, by: 'mine' | 'oracle_learn' = 'mine') => sqlite.query(PIECES).all(source, by) as Piece[];
const ids = (pieces: Piece[]) => pieces.map((piece) => piece.id);

/** Without its counts SQLite goes through all rows for each note it writes: 41 s for 20,000 notes, 12 s with them. */
function countRows(): void {
  if (sqlite.query("SELECT 1 FROM sqlite_master WHERE name = 'sqlite_stat1'").get()) return;
  if ((sqlite.query('SELECT count(*) AS n FROM oracle_documents').get() as { n: number }).n >= 200) sqlite.exec('ANALYZE');
}

async function drop(gone: string[]): Promise<void> {
  if (!gone.length) return;
  removeDocuments({ sqlite, db }, gone);
  await dropVectors(gone);
}

/** New files, by the version of their words: how a file that moved is known again. */
type Came = Map<number, { source: string; file: string; out: ReadFolder }>;

/** Is this file one that an agent's tool wrote, and nobody since? It is known already, under its own name. */
function isLearned(look: Look, name: string, stamp: string): boolean {
  const [row] = look.folder === REPO_ROOT ? piecesOf(name, 'oracle_learn') : [], before = look.seen.files.get(name);
  return !!row && (!before || before === stamp) && fs.statSync(path.join(look.folder, name)).ctimeMs <= row.at + JUST_NOW;
}

async function readPortion(look: Look, out: ReadFolder, files: string[], came: Came): Promise<void> {
  const { folder, base, seen, walked } = look, own = folder === REPO_ROOT, texts = new Map<string, string>(), newWords = new Set<string>(), old: string[] = [];
  const leave = (why: Why, file: string) => {
    const name = path.relative(folder, file);
    seen.left.set(name, why);
    out.left.add(why, file);
    if (look.leftBefore.get(name) !== why) out.news.add(why, file);
  };
  for (const file of files) {
    const name = path.relative(folder, file), stamp = walked!.notes.get(file)!, readBefore = seen.files.has(name), learned = isLearned(look, name, stamp);
    seen.files.set(name, stamp);
    if (learned) continue;
    const words = readNote(file), known = piecesOf(nameOf(base, file));
    if ('why' in words) {
      leave(words.why, file);
      if (words.why !== 'shut' && known.length) look.gone.push(name); // it holds no words any more
      continue;
    }
    if (isOfAnotherSpace(file, words.text)) { leave('private', file); if (known.length) look.gone.push(name); continue; }
    if (words.guessed) out.guessed.push(file);
    const version = contentVersion(words.text), same = known.length > 0 && known.every((piece) => piece.version === version);
    if (same && readBefore) continue; // only its date is new
    texts.set(file, words.text);
    if (same) continue; // a reading was stopped in the middle of it, perhaps: what is missing is added
    newWords.add(file);
    old.push(...ids(known));
    if (!known.length) came.set(version, { source: nameOf(base, file), file, out });
  }
  if (newWords.size) oweVectors();
  await dropVectors(old); // before the new words are there: an old vector finds the old ones
  if (own) await drop([...newWords].flatMap((file) => ids(piecesOf(path.relative(folder, file), 'oracle_learn')))); // the person wrote in it since
  if (texts.size) await quietly(() => mineFolder({ dir: base, files: [...texts.keys()], read: (file) => texts.get(file) ?? null }));
  for (const file of texts.keys()) {
    if (!piecesOf(nameOf(base, file)).length) leave('private', file); // read and not stored: its head or its place says that it is not for this arra
    else if (newWords.has(file)) out.fresh++;
  }
}

const pieceNumber = (id: string) => id.replace(/^mine_[0-9a-f]+/, '');
/** The notes whose files are not there any more: one that lies elsewhere now takes its count of uses along, the words of the others are put aside. */
async function letGo(look: Look, out: ReadFolder, came: Came): Promise<void> {
  const { folder, base, seen } = look, lost: Array<{ name: string; pieces: Piece[] }> = [], moved: string[] = [];
  if (!look.walked) out.away = -1; // the folder is not there: only what lies elsewhere now is let go
  if (!look.walked && !came.size) return;
  const uses = sqlite.query('UPDATE oracle_documents SET usage_count = ?2, last_accessed_at = ?3 WHERE id = ?1');
  for (const name of look.gone) {
    const source = nameOf(base, path.join(folder, name)), mine = piecesOf(source);
    const pieces = mine.length || folder !== REPO_ROOT ? mine : piecesOf(name, 'oracle_learn');
    if (!pieces.length) { seen.files.delete(name); continue; }
    const there = came.get(pieces[0]!.version);
    if (!there || there.source === source) { lost.push({ name, pieces }); continue; }
    const now = new Map(piecesOf(there.source).map((piece) => [pieceNumber(piece.id), piece.id]));
    for (const { id, used, last } of pieces) uses.run(now.get(pieceNumber(id)) ?? '', used, last);
    came.delete(pieces[0]!.version);
    moved.push(...ids(pieces));
    seen.files.delete(name);
    out.moved++;
    out.movedOne ??= { from: path.join(folder, name), to: there.file };
    there.out.fresh--; // its words are not new
  }
  await drop(moved);
  const missing = lost.filter(({ name }) => !fs.existsSync(path.join(folder, name))).length;
  if (!look.walked) return;
  if (missing > 10 && missing > look.known / 2) { out.away = missing; return; }
  out.gone = missing;
  // The words of a file that is only not read any more (too big, private now) are still in the file.
  const wordless = lost.filter(({ name }) => !fs.existsSync(path.join(folder, name)) || ['empty', 'no text'].includes(seen.left.get(name) ?? ''));
  out.aside = putAside(wordless.flatMap(({ pieces }) => ids(pieces)));
  await drop(lost.flatMap(({ pieces }) => ids(pieces)));
  for (const { name } of lost) seen.files.delete(name);
}

/** `again`: read every file, whatever is known. `thorough`: look at everything and ask the index as well, not only what the last look wrote down. */
export async function readFolders(again = false, { thorough = false, show = () => {} }: HowToRead = {}): Promise<ReadFolder[]> {
  const all = folders(), came: Came = new Map(), read = all.map((folder) => {
    const look = lookAt(folder, all, again ? 'again' : thorough ? 'whole' : 'quick');
    const out: ReadFolder = { folder, files: 0, fresh: 0, moved: 0, gone: 0, left: look.left, news: look.news, guessed: [] };
    return { look, out };
  });
  const todo = read.reduce((sum, { look }) => sum + look.fresh.length, 0);
  let done = 0;
  for (const { look, out } of read) for (let i = 0; i < look.fresh.length; i += PORTION) {
    const portion = look.fresh.slice(i, i + PORTION);
    await readPortion(look, out, portion, came);
    keepSeen(look.folder, { ...look.seen, dirs: new Map() }); // without the folders' stamps: after a reading that was stopped the next look is a whole one
    countRows();
    done += portion.length;
    if (todo > PORTION) show(`${done.toLocaleString('en-US')} of ${todo.toLocaleString('en-US')} notes read`);
  }
  for (const { look, out } of read) {
    await letGo(look, out, came);
    if (look.changed || out.moved) keepSeen(look.folder, look.seen);
    out.files = [...look.seen.files.keys()].filter((name) => !look.seen.left.has(name)).length;
  }
  return read.map(({ out }) => out);
}
