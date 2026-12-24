/**
 * Taking something out again. `forget that`: the note that was told or shown last. When it was told, its file is put aside and its rows go; a file of the
 * person's own is not mine to take away. `forget <folder>`: its notes leave the index, its files are not touched, and naming it again brings everything back.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readConfig, readJson, statePath, writeConfig, writeJson } from '@/arra/state.ts';
import { REPO_ROOT } from '@/config.ts';
import { db, sqlite } from '@/db/index.ts';
import { indexableBody } from '@/indexer/frontmatter.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { baseOf, fileOf, folders, rowsOf, toldBy } from './folders.ts';
import { dropVectors } from './meaning.ts';
import { inside } from './note-places.ts';
import { asideDir, freeName, putAside } from './put-aside.ts';
import { readWhatIsNew } from './up-to-date.ts';

const LAST = 'last-note.json';
/** Its file is written down, beside the index and not in it: so a note that the index could not take yet is meant too, and never an older one in its place. */
function meant(file: string | null): void {
  try { writeJson(LAST, { file }); } catch { try { fs.unlinkSync(statePath(LAST)); } catch { /* nothing is meant: then nothing is taken away */ } }
}
/** What `forget that` means: the note that was told just now ... */
export const told = (file: string): void => meant(file);
/** ... or the one that stood first in the last answer. */
export function showed(id: string | null): void {
  const row = id ? sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(id) as { f: string } | null : null;
  meant(row && fileOf(row.f));
}

/** The rows of a file below my own folder: read from it, or stored by an agent when it wrote the file. */
function rowsFrom(file: string): string[] {
  const base = baseOf(REPO_ROOT), names = [`mine/${path.basename(base)}/${path.relative(base, file)}`, path.relative(REPO_ROOT, file)];
  return (sqlite.query('SELECT id FROM oracle_documents WHERE source_file IN (?1, ?2)').all(...names) as Array<{ id: string }>).map((row) => row.id);
}

/** `aside`: where its file lies now. Null: the note is a file of the person's own, and nothing was done. */
export interface Gone { file: string; aside: string | null; words: string }

export async function forgetThat(): Promise<Gone | null> {
  const said = readJson<{ file: string | null }>(LAST, { file: null }).file, gone = said ? await forgetNote(said) : null;
  if (gone?.aside !== null) meant(null);
  return gone;
}

/** Null: neither its file nor the index had any words of it. */
export async function forgetNote(named: string): Promise<Gone | null> {
  const file = path.resolve(named), there = fs.existsSync(file);
  if (!toldBy(file)) return { file, aside: null, words: '' };
  const rows = rowsFrom(file);
  let aside: string | undefined;
  if (there) {
    aside = freeName(path.join(asideDir(), path.basename(file)));
    fs.mkdirSync(path.dirname(aside), { recursive: true });
    fs.renameSync(file, aside);
  } else aside = putAside(rows); // its file is gone already, only the index had its words
  removeDocuments({ sqlite, db }, rows);
  await dropVectors(rows);
  return aside ? { file, aside, words: indexableBody(fs.readFileSync(aside, 'utf8')) } : null;
}

/** One folder under two names: a Mac disk takes capitals, and an accent or a Thai vowel written in two ways, for the same. */
function same(a: string, b: string): boolean {
  if (a.normalize('NFC') === b.normalize('NFC')) return true;
  const [one, other] = [a, b].map((place) => fs.statSync(place, { throwIfNoEntry: false }));
  return !!one && !!other && one.dev === other.dev && one.ino === other.ino;
}

/** Why not. `partOf`: it lies in this folder, which is read whole. `waitsFor`: this folder would have to be read again now, and its disk is not there. */
export type NotForgotten = { done: false; partOf?: string; waitsFor?: string };
/** `missing`: how many of its files are not there now. Only the index had their words, so those are put aside. */
export type Forgotten = { done: true; folder: string; notes: number; missing: number };

export async function forget(named: string): Promise<Forgotten | NotForgotten> {
  const all = folders(), folder = all.find((one) => same(one, named)), partOf = all.find((one) => one !== folder && inside(folder ?? named, one));
  if (partOf || folder === REPO_ROOT) return { done: false, partOf: partOf ?? REPO_ROOT };
  if (!folder) return { done: false };
  // Of two folders with one name the second is named from one folder higher up. When the first goes, it gets its own name back and is read under that.
  const left = all.filter((one) => one !== folder), renamed = left.filter((one) => baseOf(one, left) !== baseOf(one, all));
  const waitsFor = renamed.find((one) => !fs.existsSync(one));
  if (waitsFor) return { done: false, waitsFor };
  const rows = rowsOf(folder, all), missing = rows.filter((row) => !fs.existsSync(fileOf(row.f) ?? ''));
  const out = [...rows, ...renamed.flatMap((one) => rowsOf(one, all))].map((row) => row.id);
  putAside(missing.map((row) => row.id));
  removeDocuments({ sqlite, db }, out); // before the list: stopped in between, the next look reads them again
  writeConfig({ ...readConfig()!, folders: left });
  await dropVectors(out);
  if (renamed.length) await readWhatIsNew();
  return { done: true, folder, notes: new Set(rows.map((row) => row.f)).size, missing: new Set(missing.map((row) => row.f)).size };
}
