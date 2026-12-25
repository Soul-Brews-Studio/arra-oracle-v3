/**
 * A file of notes that was brought here (notes-file.ts), checked as a whole before anything is laid down. Each note waits in a folder below `.arra`, on
 * the disk where it will lie: when it is cut off, was changed on the way, or the disk is full, nothing has happened yet.
 */
import fs from 'node:fs';
import path from 'node:path';
import { onOneLine } from './left-out.ts';
import { LIST, NotWhole, readNotesFile, sha, type Manifest } from './notes-file.ts';
import { NOTE } from './walk.ts';

/** What is wrong with a file that was brought, as a sentence for the person. */
export class NotTaken extends Error {
  constructor(why: string, what = 'Nothing was changed.') { super(`${why} ${what}`); }
}
export interface Arrived { list: Manifest; /** Where each note waits, by its name. */ waiting: ReadonlyMap<string, string> }

const isText = (value: unknown): value is string => typeof value === 'string';
/** Is this the list of a pack? Its words come from another machine, so nothing in it is taken for granted. */
function isList(value: unknown): value is Manifest {
  const list = value as Partial<Manifest> | null;
  return list?.format === 'arra-notes 1' && isText(list.machine) && isText(list.folder) && isText(list.madeAt) && /^[0-9a-f]{8,64}$/.test(String(list.from))
    && Array.isArray(list.leftOut) && list.leftOut.every(isText)
    && Array.isArray(list.notes) && list.notes.every((note) => isText(note?.path) && NOTE.test(note.path) && isText(note.sha256) && Number.isFinite(note.at));
}
/** A name below a folder and nothing else: no way up, no hidden part, no way out. */
const leadsOut = (name: string) => name.includes('\0') || name.split('/').some((part) => !part || part.startsWith('.'));

const isZip = (file: string): boolean => {
  const start = Buffer.alloc(2), open = fs.openSync(file, 'r');
  try { fs.readSync(open, start, 0, 2, 0); } finally { fs.closeSync(open); }
  return start[0] === 0x1f && start[1] === 0x8b;
};

/** `into`: an empty folder. */
export async function openArrived(file: string, into: string): Promise<Arrived> {
  if (!isZip(file)) throw new NotTaken('That is no file of arra notes.');
  const waiting = new Map<string, string>(), sums = new Map<string, string>();
  let said: unknown;
  try {
    for await (const { name, bytes } of readNotesFile(file)) {
      if (name === LIST) { said = JSON.parse(bytes.toString('utf8')); continue; }
      const place = path.join(into, String(waiting.size));
      fs.writeFileSync(place, bytes, { flag: 'wx' });
      waiting.set(name, place);
      sums.set(name, sha(bytes));
    }
  } catch (error) {
    if (error instanceof NotWhole) throw new NotTaken('That file did not arrive whole. Bring it here once more.');
    if (error instanceof SyntaxError) throw new NotTaken('That is no file of arra notes.');
    throw error;
  }
  const format = (said as Partial<Manifest> | null)?.format ?? '';
  if (/^arra-notes (?!1$)/.test(format)) throw new NotTaken('That file was packed by a newer arra. Bring the arra on this machine up to date first.');
  if (!isList(said)) throw new NotTaken('That is no file of arra notes.');
  const names = new Set(said.notes.map((note) => note.path)), odd = said.notes.find((note) => leadsOut(note.path));
  if (odd) throw new NotTaken(`A name in that file leads out of its folder: ${onOneLine(odd.path)}.`);
  const wrong = said.notes.find((note) => sums.get(note.path) !== note.sha256)?.path ?? [...waiting.keys()].find((name) => !names.has(name));
  if (wrong !== undefined || names.size !== said.notes.length) {
    throw new NotTaken(`${onOneLine(wrong ?? 'A note')} is not as it was packed. Bring the file here once more.`);
  }
  for (const { path: name, at } of said.notes) fs.utimesSync(waiting.get(name)!, new Date(at), new Date(at)); // the day of a note is the day it was written
  return { list: said, waiting };
}
