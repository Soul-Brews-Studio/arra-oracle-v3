/**
 * The indexes of before. Each lies whole in `.arra/before/<day>-<time>/`, named by the moment it was put aside, with the list of folders it was made from. None
 * is ever deleted here: a person can move the older ones to the Trash (tidy-say.ts). A damaged one says so in its name, and so does what a killed start-over left: `arra again --back` never takes those.
 */
import fs from 'node:fs';
import path from 'node:path';
import { leftovers } from './at-work.ts';
import { changePlaces } from './change-places.ts';
import { today } from './place-and-day.ts';
import { count } from './say.ts';

const NAME = /^(\d{4}-\d\d-\d\d)-(\d\d)\.(\d\d)\.(\d\d)(?:-\d+)?(-damaged|-unfinished)?$/;
/** What the index is made of. Everything else in `.arra` stays where it is (which folders are read, what was put aside), and so do the settings, mostly. */
export const VECTORS = 'lancedb', WORDS = 'oracle.db', PARTS = [VECTORS, WORDS];
const SIDES = ['-wal', '-shm', '-journal']; // what SQLite keeps beside its file
/** Kept with an index of before, as they were: the list of folders, from which its rows have their names, and the settings, which name its model. */
export const LIST = 'arra.json', SETTINGS = 'vector-server.json';

export const oldDir = (dataDir: string): string => path.join(dataDir, 'before');
export interface OldIndex { at: string; since: Date; whole: boolean }

/** The oldest first. */
export function oldIndexes(dataDir: string): OldIndex[] {
  return namesIn(oldDir(dataDir)).sort().flatMap((name) => {
    const [, day, ...time] = NAME.exec(name) ?? [], at = path.join(oldDir(dataDir), name);
    return day && fs.existsSync(path.join(at, WORDS)) ? [{ at, since: new Date(`${day}T${time.slice(0, 3).join(':')}`), whole: !time[3] }] : [];
  });
}
/** All that start-overs put aside, also what is damaged or unfinished: the newest whole one, to go back to, and the others. No name that is not ours. */
export function spareIndexes(dataDir: string): { keep?: OldIndex; spare: OldIndex[] } {
  const all = namesIn(oldDir(dataDir)).sort().flatMap((name): OldIndex[] => {
    const at = path.join(oldDir(dataDir), name), known = oldIndexes(dataDir).find((one) => one.at === at);
    return known ? [known] : NAME.test(name) && fs.lstatSync(at).isDirectory() ? [{ at, since: new Date(0), whole: false }] : [];
  });
  const keep = all.filter((one) => one.whole).at(-1);
  return { ...(keep && { keep }), spare: all.filter((one) => one !== keep) };
}
const namesIn = (dir: string): string[] => { try { return fs.readdirSync(dir); } catch { return []; } };

/** A name for what is put aside now. Two in one second: the later one has the higher number, also when an earlier name is free again. */
export function newOldName(dataDir: string, end: '' | '-damaged' | '-unfinished' = ''): string {
  const now = `${today()}-${new Date().toTimeString().slice(0, 8).replaceAll(':', '.')}`;
  const numbers = namesIn(oldDir(dataDir)).filter((name) => name.startsWith(now)).map((name) => Number(/^-(\d+)/.exec(name.slice(now.length))?.[1] ?? 1));
  const number = Math.max(0, ...numbers) + 1;
  return path.join(oldDir(dataDir), `${now}${number > 1 ? `-${number}` : ''}${end}`);
}

/** What a killed start-over left is put there too, and never deleted. Gives where each lies now. */
export const putLeftoversAside = (dataDir: string): string[] => leftovers(dataDir).map((left) => {
  const aside = newOldName(dataDir, '-unfinished');
  fs.mkdirSync(oldDir(dataDir), { recursive: true });
  fs.renameSync(left, aside);
  return aside;
});

/** Bytes of a file or of all that lies in a folder; 0 when it is not there. */
export function sizeOf(at: string): number {
  const it = fs.lstatSync(at, { throwIfNoEntry: false });
  if (!it) return 0;
  return it.isDirectory() ? fs.readdirSync(at).reduce((sum, name) => sum + sizeOf(path.join(at, name)), 0) : it.size;
}
export const mb = (bytes: number): string => count(Math.ceil(bytes / 1024 / 1024), 'MB', 'MB');
export function indexSize(dataDir: string): number {
  return [...PARTS, ...SIDES.map((side) => WORDS + side)].reduce((sum, part) => sum + sizeOf(path.join(dataDir, part)), 0);
}

function change(dataDir: string, other: string, part: string): void {
  const now = path.join(dataDir, part), its = path.join(other, part);
  if (!fs.existsSync(its)) return;
  for (const side of SIDES) if (fs.existsSync(now + side)) fs.renameSync(now + side, its + side); // a damaged one still has them: never beside another one
  if (fs.existsSync(now)) changePlaces(now, its); else fs.renameSync(its, now);
}

/** The model that made the vectors of an index, by its name in the settings. */
function modelOf(dir: string): string {
  const file = path.join(dir, SETTINGS);
  try { return Object.keys((JSON.parse(fs.readFileSync(file, 'utf8')) as { collections: object }).collections).join(); } catch { return ''; }
}

/**
 * The index in use and the one in `other` change places. Two steps, and whoever is killed between them has the words of the older one and the vectors of the
 * newer one: it finds every note, and what it finds by meaning is right, because both were made from the same files. So the order says which one is `newer`.
 */
export function takePlace(dataDir: string, other: string, newer: 'other' | 'in use'): void {
  for (const part of newer === 'other' ? PARTS : [...PARTS].reverse()) change(dataDir, other, part);
  if (modelOf(dataDir) !== modelOf(other)) change(dataDir, other, SETTINGS); // else those of now know better where their model answers
  if (!fs.existsSync(path.join(other, WORDS))) fs.rmSync(other, { recursive: true }); // there was none in use
}
