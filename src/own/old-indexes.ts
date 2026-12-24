/**
 * The indexes of before. Each lies whole in `.arra/before/<day>-<time>/`, named by the moment it was put aside, with the list of folders it was made from. None
 * is ever deleted. A damaged one says so in its name, and so does what a killed start-over left: `arra again --back` never takes those.
 */
import fs from 'node:fs';
import path from 'node:path';
import { leftovers } from './at-work.ts';
import { changePlaces } from './change-places.ts';
import { today } from './place-and-day.ts';
import { count } from './say.ts';

const NAME = /^(\d{4}-\d\d-\d\d)-(\d\d)\.(\d\d)\.(\d\d)(?:-\d+)?(-damaged|-unfinished)?$/;
/** What the index is made of. Everything else in `.arra` (which folders are read, the choice of the embedder, what was put aside) stays where it is. */
export const VECTORS = 'lancedb', WORDS = 'oracle.db', PARTS = [VECTORS, WORDS];
const SIDES = ['-wal', '-shm', '-journal']; // what SQLite keeps beside its file
/** Kept with an index of before, as they were: the list of folders, from which its rows have their names, and the choice of the embedder. */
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
const namesIn = (dir: string): string[] => { try { return fs.readdirSync(dir); } catch { return []; } };

/** A name for what is put aside now. Two in one second: the later one has a number. */
export function newOldName(dataDir: string, end: '' | '-damaged' | '-unfinished' = ''): string {
  const now = `${today()}-${new Date().toTimeString().slice(0, 8).replaceAll(':', '.')}`;
  const taken = new Set(namesIn(oldDir(dataDir)).map((name) => name.replace(/-[a-z]+$/, '')));
  let name = now;
  for (let n = 2; taken.has(name); n++) name = `${now}-${n}`;
  return path.join(oldDir(dataDir), `${name}${end}`);
}

/** What a killed start-over left is put there too, and never deleted. Gives where each lies now. */
export const putLeftoversAside = (dataDir: string): string[] => leftovers(dataDir).flatMap((left) => {
  const aside = newOldName(dataDir, '-unfinished');
  fs.mkdirSync(oldDir(dataDir), { recursive: true });
  try { fs.renameSync(left, aside); return [aside]; } catch { return []; } // another window did it just now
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

/**
 * The index in use and the one in `other` change places. Two steps, and whoever is killed between them has the words of the older one and the vectors of the
 * newer one: it finds every note, and what it finds by meaning is right, because both were made from the same files. So the order says which one is `newer`.
 */
export function takePlace(dataDir: string, other: string, newer: 'other' | 'in use'): void {
  for (const part of newer === 'other' ? PARTS : [...PARTS].reverse()) change(dataDir, other, part);
  if (!fs.existsSync(path.join(other, WORDS))) fs.rmSync(other, { recursive: true }); // there was none in use
}
