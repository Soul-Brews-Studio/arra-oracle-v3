/**
 * The inner half of `arra again`, in a process of its own. Its data folder is a workspace, so the index in use is not even open here, and nothing it does is
 * seen before its parent lets the new index take the place. It prints lines that begin with `step`, and last one line of JSON.
 *
 *   copy   on a copy of the index: what files say is taken out and read anew, what no file knows is given back, and both are compared
 *   new    there is no index that could be copied: everything is read from the files
 *   back   an index of before is about to be used again: the notes of folders that are not read any more leave it. ARRA_LIST is the arra.json of now
 */
import fs from 'node:fs';
import path from 'node:path';
import { readConfig } from '@/arra/state.ts';
import { ORACLE_DATA_DIR } from '@/config.ts';
import { db, sqlite } from '@/db/index.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { dropSideLists } from '@/search/side-lists.ts';
import { guard, quietly } from './app.ts';
import { inside, readFolders, rowsOf, type ReadFolder, type Row } from './folders.ts';
import { rememberMark, type Kept } from './keep-vectors.ts';
import { removeRows, removeVectors } from './left-vectors.ts';
import { forgetSeen } from './looks.ts';
import { keepSmall } from './keep-small.ts';
import { oweVectors, setUpMeaning, writeKept, writeVectors } from './meaning.ts';
import { isGone, leaving, placesOf, type List } from './note-places.ts';
import { VECTORS } from './old-indexes.ts';
import { putAside } from './put-aside.ts';
import { at, count } from './say.ts';
import { Refused, trouble, troubleOf } from './trouble.ts';
import { keepWhatNoFileKnows } from './what-no-file-knows.ts';

export interface Again {
  /** Notes, one for each file: in the index of before, and now. */
  before: number; after: number;
  /** Notes of before that went: their file is gone, or is no note any more. */
  gone: string[];
  /** Folders that are not there now, or (`shut`) may not be opened. What was known of them stays. */
  away: Array<{ folder: string; notes: number; shut: boolean }>;
  /** Folders in which something was not read that a person may expect to be read. */
  leftOut: Array<{ folder: string; missed: number }>;
  /** The model that understands the notes, when there is one. */
  model?: string;
  /** `kept`: it did not answer, and what is known of the meaning is from before. `part`: it did not answer, and nothing is known from before. */
  meaning: 'none' | 'new' | 'part' | 'kept';
  /** Vectors of before that were taken over. `unknown`: none, for nobody had written down how they were made. */
  vectors?: Kept;
}
export interface Back { notes: number }
/** `unusable`: SQLite finds nothing wrong with the file, and yet the program cannot open it, or a table is missing. */
export type Said = Again | Back | { stop: string; unusable?: boolean };

const step = (text: string) => console.log(`step ${text}`);
const names = () => new Set((sqlite.query('SELECT DISTINCT source_file AS f FROM oracle_documents').all() as Array<{ f: string }>).map((row) => row.f));

/**
 * Each note by its file, with the version of its words. Not by its name in the index: a note that an agent wrote gets another one there when the person
 * writes in it.
 */
function notesByFile(placeOf: ReturnType<typeof placesOf>): Map<string, number> {
  const rows = sqlite.query('SELECT source_file AS f, max(updated_at) AS version FROM oracle_documents GROUP BY 1').all();
  return new Map((rows as Array<{ f: string; version: number }>).map((row) => [placeOf(row.f)?.file ?? row.f, row.version]));
}
/** The notes of before that are not there any more. One that only moved still is: its words came in with another file. */
function goneOf(before: Map<string, number>, now: Map<string, number>): string[] {
  const came = new Map<number, number>();
  for (const [file, version] of now) if (!before.has(file)) came.set(version, (came.get(version) ?? 0) + 1);
  return [...before].filter(([file, version]) => {
    if (now.has(file)) return false;
    const left = came.get(version) ?? 0;
    came.set(version, left - 1);
    return left < 1;
  }).map(([file]) => file);
}

/** Every note that has a file is taken out and read again. Not those of a folder that nobody can look into now: they stay as they are. */
async function readAnew(look: ReadFolder[]): Promise<void> {
  const placeOf = placesOf(), fileOf = (row: Row) => placeOf(row.f)?.file ?? '', known = names();
  const closed = look.flatMap((one) => [...one.left.files].filter(([, why]) => why === 'shut' || why === 'closed').map(([place]) => place));
  const open = look.filter((one) => one.away !== -1).flatMap((one) => rowsOf(one.folder));
  const rows = open.filter((row) => !closed.some((dir) => inside(fileOf(row), dir))), ids = rows.map((row) => row.id);
  const gone = rows.filter((row) => isGone(fileOf(row)));
  putAside(gone.map((row) => row.id));
  const giveBack = keepWhatNoFileKnows(ids);
  removeDocuments({ sqlite, db }, ids);
  await quietly(() => readFolders(true));
  giveBack();
  for (const row of gone) known.delete(row.f);
  const now = names(), lost = [...known].filter((name) => !now.has(name));
  if (!lost.length) return;
  const some = `${lost.slice(0, 3).map((name) => at(placeOf(name)?.file ?? name)).join(', ')}${lost.length > 3 ? ', ...' : ''}`;
  throw new Refused(`${lost.length} of ${count(known.size, 'note')} would be missing in the new index, though the files are there: ${some}.`);
}

/** All vectors anew, but for those that would come out the same (keep-vectors.ts; ARRA_OLD_VECTORS: where they lie). When the embedder does not answer, those of before are better than some: then the list of them is put back as it was. */
async function understandAnew(): Promise<Pick<Again, 'meaning' | 'vectors'>> {
  const from = process.env.ARRA_OLD_VECTORS, had = sqlite.query("SELECT 1 FROM vector_index_manifest WHERE content_hash LIKE 'sha256:%' LIMIT 1").get();
  const markAsBefore = rememberMark();
  sqlite.exec('CREATE TEMP TABLE understood AS SELECT * FROM vector_index_manifest');
  sqlite.exec('DELETE FROM vector_index_manifest');
  const vectors = from && had ? await writeKept(from) : undefined;
  const { failed } = await writeVectors(step), { n } = sqlite.query('SELECT count(*) AS n FROM understood').get() as { n: number };
  await keepSmall({ most: 1, pause: 0 }); // a copy that nobody else has open
  if (!failed) return { meaning: 'new', vectors };
  if (!n) return { meaning: 'part' };
  sqlite.transaction(() => { sqlite.exec('DELETE FROM vector_index_manifest'); sqlite.exec('INSERT INTO vector_index_manifest SELECT * FROM understood'); markAsBefore(); })();
  return { meaning: 'kept' };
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
  dropSideLists(sqlite);
  const placeOf = placesOf(), before = notesByFile(placeOf);
  step('I read your files');
  const look = await quietly(() => readFolders(false, { thorough: true })); // what is new comes in, the words of what is gone are put aside
  if (before.size) await readAnew(look);
  const now = notesByFile(placeOf), model = await setUpMeaning(), understood = model ? await understandAnew() : { meaning: 'none' as const };
  sqlite.exec('ANALYZE'); // without its counts SQLite reads the index of tenants instead of the one of files: 58 s for 20,000 notes
  sqlite.exec('VACUUM'); // what was taken out leaves room inside the file: here on a copy that nobody waits for, and stopIfFull asked for the room
  return {
    before: before.size, after: now.size, model, ...understood,
    gone: goneOf(before, now),
    away: look.filter((one) => one.away === -1)
      .map(({ folder }) => ({ folder, notes: new Set(rowsOf(folder).map((row) => row.f)).size, shut: !isGone(folder) })),
    leftOut: look.filter((one) => one.away !== -1).map(({ folder, left }) => ({ folder, missed: left.missed() })).filter((one) => one.missed),
  };
}

async function back(): Promise<Back> {
  await open();
  const out = leaving(readConfig()!, JSON.parse(process.env.ARRA_LIST!) as List), ids = out.flatMap(rowsOf).map((row) => row.id);
  removeRows(ids);
  out.forEach(forgetSeen);
  if (fs.existsSync(path.join(ORACLE_DATA_DIR, VECTORS))) await removeVectors(ids); // else they lie with the vectors in use, which are not touched here: the next look does it
  return { notes: names().size };
}

if (import.meta.main) {
  const parent = process.ppid;
  setInterval(() => { if (process.ppid !== parent) process.kill(-process.pid, 'SIGKILL'); }, 300); // nobody waits for it any more: it and what it started end
  let said: Said;
  try {
    said = await (process.argv[2] === 'back' ? back() : again());
    oweVectors(); // killed before the settings change places, they may name another model than this one: the next look sees which notes have no vector of it
  } catch (error) {
    said = error instanceof Unusable ? { stop: error.message, unusable: true } : { stop: trouble(error) };
  }
  console.log(JSON.stringify(said));
  process.exit(0);
}
