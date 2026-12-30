/** Compares a folder with what the last look at it found: which files are new or changed, which are not there any more. It opens no note and writes nothing. */
import fs from 'node:fs';
import path from 'node:path';
import { ORACLE_DATA_DIR, REPO_ROOT } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { baseOf, inside, rowsOf } from './folders.ts';
import { LeftOut, type Why } from './left-out.ts';
import { privateSpacesMissing, seenIn, THEIRS, withNames, type Seen } from './looks.ts';
import { lookAgain, sameStamp, walkNotes, type How, type Leave, type Walked } from './walk.ts';

export interface Look {
  folder: string;
  /** Where the names of its notes in the index begin (folders.ts). */
  base: string;
  /** Null: the folder is not there, or may not be opened. */
  walked: Walked | null;
  left: LeftOut;
  /** What the next look compares with. The new files are written into it as they are read. */
  seen: Seen;
  /** How many notes were known before this look. */
  known: number;
  /** Files to read. */
  fresh: string[];
  /** Notes that are known and whose file is not among the notes now, by their name below the folder. */
  gone: string[];
  /** What was left out the last time, and what is now and was not then. */
  leftBefore: ReadonlyMap<string, Why>; news: LeftOut;
  /** Is there anything to write down? */
  changed: boolean;
}
/** `again`: as if nothing had been read. `whole`: everything, and the index is asked too. `quick`: what is new, for somebody who waits for an answer. */
export type Way = 'again' | 'whole' | 'quick';

/** ms. A folder where a whole look takes longer is looked at by the stamps of the folders in it; whole once a day, or when it is named. */
const LONG = 100;
const DAY = 24 * 60 * 60 * 1000;
const nothingSeen = (): Seen => ({ whole: 0, apart: '', files: new Map(), left: new Map(), dirs: new Map() });

/**
 * What the index has from a folder, by the names below it. In this arra's own folder also what an agent's tool wrote (`oracle_learn`): its names have
 * no `mine/`.
 */
function indexed(folder: string, base: string): Set<string> {
  const start = `mine/${path.basename(base)}/`.length;
  const names = new Set(rowsOf(folder).map((row) => path.relative(folder, path.join(base, row.f.slice(start)))));
  if (folder !== REPO_ROOT) return names;
  const learned = sqlite.query("SELECT source_file AS f FROM oracle_documents WHERE created_by = 'oracle_learn'").all() as Array<{ f: string }>;
  for (const { f } of learned) names.add(f);
  return names;
}

/** Folders with notes that were read before. A git clone that was one of them goes on being read: somebody began to keep the versions of their notes. */
function notesHomes(folder: string, seen: Seen): (dir: string) => boolean {
  let homes: string[] | undefined;
  return (dir) => {
    homes ??= [...new Set([...seen.files.keys()].filter((name) => !/(?:^|\/)ψ\//.test(name)).map((name) => path.dirname(path.join(folder, name))))];
    return homes.some((home) => inside(home, dir));
  };
}

function walk(folder: string, how: How, was: Seen, quick: boolean): { walked: Walked; whole: boolean; long: boolean } {
  const full = (name: string) => path.join(folder, name), started = performance.now();
  if (quick) {
    const names = [...was.files.keys(), ...was.left.keys()].filter((name) => !THEIRS.has(was.left.get(name)!)); // what is theirs waits for a whole look
    const files = new Set(names.map(full)), dirs = new Map([...was.dirs].map(([name, stamp]) => [full(name), stamp]));
    const walked = lookAgain(folder, how, { files, dirs });
    if (walked) return { walked, whole: false, long: true };
  }
  const walked = walkNotes(folder, { ...how, readBefore: notesHomes(folder, was) });
  return { walked, whole: true, long: performance.now() - started > LONG };
}

export function lookAt(folder: string, all: readonly string[], way: Way): Look {
  const kept = way === 'again' ? null : seenIn(folder), before = kept ?? nothingSeen(), base = baseOf(folder);
  const below = (file: string) => path.relative(folder, file), full = (name: string) => path.join(folder, name);
  const own = [...all.filter((one) => one !== folder && inside(one, folder)), ORACLE_DATA_DIR], leave: Leave = new Map(own.map((one) => [one, 'apart']));
  const apart = own.sort().join('\n');
  const quick = way === 'quick' && before.dirs.size > 0 && before.apart === apart && Math.abs(Date.now() - before.whole) < DAY;
  const found = fs.existsSync(folder) ? walk(folder, { leave, unsure: privateSpacesMissing() }, before, quick) : null, walked = found?.walked;
  const was = walked ? withNames(before, () => [...walked.notes.keys(), ...walked.left.files.keys()].map(below)) : before;
  const has = kept && way === 'quick' ? null : indexed(folder, base);
  const names = new Set([...was.files.keys(), ...has ?? []].filter((name) => !was.left.has(name)));
  const look = { folder, base, known: names.size, fresh: [] as string[], leftBefore: was.left, news: new LeftOut() };
  if (!walked || walked.unseen.includes(folder)) {
    return { ...look, walked: null, left: walked?.left ?? new LeftOut(), seen: was, gone: [...names], changed: false };
  }

  const { whole, long } = found!, seen: Seen = { whole: whole ? Date.now() : was.whole, apart, files: new Map(was.files), left: new Map(), dirs: new Map() };
  if (long) for (const [dir, stamp] of walked.dirs) seen.dirs.set(below(dir), stamp);
  for (const [file, why] of walked.left.files) {
    seen.left.set(below(file), why);
    if (was.left.get(below(file)) !== why) look.news.add(why, file);
  }
  for (const [file, stamp] of walked.notes) {
    const name = below(file), why = was.left.get(name);
    if (!sameStamp(was.files.get(name), stamp) || (has && !why && !has.has(name))) look.fresh.push(file);
    else if (why) { seen.left.set(name, why); walked.left.add(why, file); } // it was opened once and holds nothing to read
  }
  if (!whole) for (const [name, why] of was.left) if (THEIRS.has(why) && !walked.notes.has(full(name))) seen.left.set(name, why);
  const unseen = (file: string) => walked.unseen.some((place) => inside(file, place));
  const notThere = (name: string) => !walked.notes.has(full(name)) && !unseen(full(name)), gone = [...names].filter(notThere);
  for (const name of was.files.keys()) if (was.left.has(name) && notThere(name)) seen.files.delete(name); // nothing was known of it
  const moved = long && (whole || [...seen.dirs].some(([dir, stamp]) => was.dirs.get(dir) !== stamp));
  const changed = !kept || moved || look.fresh.length > 0 || gone.length > 0 || look.news.files.size > 0 || was.left.size !== seen.left.size;
  return { ...look, walked, left: walked.left, seen, gone, changed };
}
