/**
 * The inner half of `arra again`, in a process of its own. Its data folder is a workspace, so the index in use is not even open here, and nothing it does is
 * seen before its parent lets the new index take the place. It prints lines that begin with `step`, and last one line of JSON.
 *
 *   copy   on a copy of the index: what files say is taken out and read anew, what no file knows is given back, and both are compared
 *   new    there is no index that could be copied: everything is read from the files
 *   back   an index of before is about to be used again: the notes of folders that are not read any more leave it. ARRA_FOLDERS says which are read now
 */
import fs from 'node:fs';
import path from 'node:path';
import { ORACLE_DATA_DIR } from '@/config.ts';
import { db, sqlite } from '@/db/index.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { guard, quietly } from './app.ts';
import { folders, readFolders, rowsOf, type ReadFolder, type Row } from './folders.ts';
import { dropVectors, setUpMeaning, writeVectors } from './meaning.ts';
import { inside, placesOf, rowsLeaving } from './note-places.ts';
import { VECTORS } from './old-indexes.ts';
import { putAside } from './put-aside.ts';
import { at, count, typed } from './say.ts';
import { Refused, trouble, troubleOf } from './trouble.ts';
import { keepWhatNoFileKnows } from './what-no-file-knows.ts';

export interface Again {
  /** Notes, one for each file: in the index of before, and now. */
  before: number; after: number;
  /** Notes of before that went: their file is gone, or is no note any more. */
  gone: string[];
  /** Folders that are not there now. What was known of them stays. */
  away: Array<{ folder: string; notes: number }>;
  /** Folders in which something was not read: other files, git clones, notes of a private space. */
  leftOut: Array<{ folder: string; others: number; clones: number; closed: number }>;
  /** The model that understands the notes, when there is one. */
  model?: string;
  /** `kept`: it did not answer, and what is known of the meaning is from before. `part`: it did not answer, and nothing is known from before. */
  meaning: 'none' | 'new' | 'part' | 'kept';
}
export interface Back { notes: number }
/** `unusable`: SQLite finds nothing wrong with the file, and yet the program cannot open it, or a table is missing. */
export type Said = Again | Back | { stop: string; unusable?: boolean };

const sum = (all: Iterable<number>) => [...all].reduce((so, n) => so + n, 0);
const step = (text: string) => console.log(`step ${text}`);
const names = () => new Set((sqlite.query('SELECT DISTINCT source_file AS f FROM oracle_documents').all() as Array<{ f: string }>).map((row) => row.f));

const mayRead = (file: string): boolean => { try { fs.accessSync(file, fs.constants.R_OK); return true; } catch { return false; } };

/** Every note that has a file is taken out and read again. Not those of a folder that nobody can look into now: they stay as they are. */
async function readAnew(look: ReadFolder[], all: string[]): Promise<void> {
  const placeOf = placesOf(all), fileOf = (row: Row) => placeOf(row.f)?.file ?? '', closed = look.flatMap((one) => one.closed), known = names();
  const open = look.filter((one) => one.away !== -1).flatMap((one) => rowsOf(one.folder, all));
  const rows = open.filter((row) => !closed.some((dir) => inside(fileOf(row), dir))), ids = rows.map((row) => row.id);
  const gone = rows.filter((row) => !fs.existsSync(fileOf(row)));
  putAside(gone.map((row) => row.id));
  const giveBack = keepWhatNoFileKnows(ids);
  removeDocuments({ sqlite, db }, ids);
  await quietly(() => readFolders(true));
  giveBack();
  for (const row of gone) known.delete(row.f);
  const now = names(), lost = [...known].filter((name) => !now.has(name));
  if (!lost.length) return;
  const some = `${lost.slice(0, 3).map((name) => at(placeOf(name)?.file ?? name)).join(', ')}${lost.length > 3 ? ', ...' : ''}`;
  const shut = lost.map(placeOf).find((one) => one && !mayRead(one.file));
  throw new Refused(`${lost.length} of ${count(known.size, 'note')} would be missing in the new index`
    + (shut ? `: I may not read ${some}. To let me: chmod -R u+rX ${typed(shut.folder)}` : `, though the files are there: ${some}.`));
}

/** All vectors anew. When the embedder does not answer, those of before are better than some: then the list of them is put back as it was. */
async function understandAnew(): Promise<Again['meaning']> {
  sqlite.exec('CREATE TEMP TABLE understood AS SELECT * FROM vector_index_manifest');
  sqlite.exec('DELETE FROM vector_index_manifest');
  const { failed } = await writeVectors(step), { n } = sqlite.query('SELECT count(*) AS n FROM understood').get() as { n: number };
  if (!failed) return 'new';
  if (!n) return 'part';
  sqlite.transaction(() => { sqlite.exec('DELETE FROM vector_index_manifest'); sqlite.exec('INSERT INTO vector_index_manifest SELECT * FROM understood'); })();
  return 'kept';
}

class Unusable extends Error {}
/** The first look into it: here the program brings the tables up to date, and may fail. Later on an error is no reason to give this index up. */
async function open(): Promise<void> {
  try { // `guard` waits for whoever is building the tables just now: here nobody is, so they are looked at before it
    await quietly(() => { for (const table of ['oracle_documents', 'oracle_fts', 'vector_index_manifest']) sqlite.query(`SELECT 1 FROM ${table}`).get(); });
    await guard();
  } catch (error) { throw [null, 'damaged'].includes(troubleOf(error)) ? new Unusable(trouble(error)) : error; }
}

async function again(): Promise<Again> {
  await open();
  const before = names(), all = folders(), placeOf = placesOf(all);
  step('I read your files');
  const look = await quietly(() => readFolders()); // as at every question: what is new comes in, the words of what is gone are put aside
  if (before.size) await readAnew(look, all);
  const now = names(), model = await setUpMeaning(), meaning = model ? await understandAnew() : 'none';
  sqlite.exec('ANALYZE'); // without its counts SQLite reads the index of tenants instead of the one of files: 58 s for 20,000 notes
  return {
    before: before.size, after: now.size, model, meaning,
    gone: [...before].filter((name) => !now.has(name)).map((name) => placeOf(name)?.file ?? name),
    away: look.filter((one) => one.away === -1).map(({ folder }) => ({ folder, notes: new Set(rowsOf(folder, all).map((row) => row.f)).size })),
    leftOut: look.map(({ folder, others, clones, closed }) => ({ folder, others: sum(others.values()), clones: clones.length, closed: closed.length }))
      .filter((one) => one.others || one.clones || one.closed),
  };
}

async function back(): Promise<Back> {
  await guard();
  const ids = rowsLeaving(folders(), JSON.parse(process.env.ARRA_FOLDERS!) as string[]).map((row) => row.id);
  removeDocuments({ sqlite, db }, ids);
  if (fs.existsSync(path.join(ORACLE_DATA_DIR, VECTORS))) await dropVectors(ids); // else it goes with the vectors in use, and those are not touched here
  return { notes: names().size };
}

if (import.meta.main) {
  const parent = process.ppid;
  setInterval(() => { if (process.ppid !== parent) process.kill(-process.pid, 'SIGKILL'); }, 300); // nobody waits for it any more: it and what it started end
  let said: Said;
  try { said = await (process.argv[2] === 'back' ? back() : again()); } catch (error) {
    said = error instanceof Unusable ? { stop: error.message, unusable: true } : { stop: trouble(error) };
  }
  console.log(JSON.stringify(said));
  process.exit(0);
}
