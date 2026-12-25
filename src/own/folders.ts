/**
 * The folders an own arra reads, and what their notes are called in the index. When they are read: read-folders.ts. The rows are written by `mineFolder`, which
 * calls a note `mine/<name of its folder>/<its place in there>`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readConfig, writeConfig } from '@/arra/state.ts';
import { REPO_ROOT } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { forgetSeen, seenIn } from './looks.ts';
import { TOLD } from './tell.ts';
import { passedOver } from './walk.ts';

export { readFolders, type ReadFolder } from './read-folders.ts';

export const folders = (): string[] => readConfig()?.folders ?? [];
export const inside = (file: string, folder: string) => file === folder || file.startsWith(folder.endsWith('/') ? folder : `${folder}/`);

/** Where a folder really lies; for one that may not be opened, where it is said to lie. */
export const realOf = (place: string): string => { try { return fs.realpathSync.native(place); } catch { return place; } };
const alike = (one: string, other: string) => one.normalize('NFC').toLowerCase() === other.normalize('NFC').toLowerCase();
/** The folder as the disk writes it: `~/Notes` and `~/notes` are one on a Mac. A link keeps its own name. */
export const asOnDisk = (folder: string): string => { const real = realOf(folder); return alike(real, folder) ? real : folder; };

/**
 * The folder that this one is read as a part of. One that lies in another but is passed over there (a git clone, a hidden one) is no part of it, unless
 * its notes were read before it became a clone. Those in the ψ of a clone do not count: they are read of every clone.
 */
export function partOf(folder: string, all = folders()): string | undefined {
  const real = realOf(folder);
  return all.find((one) => {
    const whole = realOf(one);
    if (!inside(real, whole)) return false;
    const below = path.relative(whole, real), notes = () => [...seenIn(one)?.files.keys() ?? []].filter((name) => inside(name, below));
    return !below || !passedOver(whole, below) || notes().some((name) => !name.slice(below.length).includes('/ψ/'));
  });
}

/** The list lies in a file, and two windows may change it at one moment: the index is the lock, so none of them writes over what the other one added. */
export const alone = <T>(change: () => T): T => sqlite.transaction(change).immediate();

/** False: it is read already, by itself or as a part of another one. */
export const addFolder = (folder: string): boolean => alone(() => {
  if (partOf(folder)) return false;
  const config = readConfig()!, known = config.folders ?? [], taken = new Set(known.map((one) => path.basename(baseOf(one))));
  let base = folder;
  while (taken.has(path.basename(base)) && path.dirname(base) !== base) base = path.dirname(base); // the second one of a name is named from a folder higher up
  forgetSeen(folder);
  writeConfig({ ...config, folders: [...known, folder], names: { ...config.names, [folder]: base } });
  return true;
});

/** Where the names of a folder's notes begin: the folder itself, or one above it. It stays what it was when the folder was named first. */
export const baseOf = (folder: string): string => readConfig()?.names?.[folder] ?? folder;
/** What the index calls a file. */
export const nameOf = (base: string, file: string) => `mine/${path.basename(base)}/${path.relative(base, file).split(path.sep).join('/')}`;

/** The file a row of the search is from. */
export function fileOf(source: string): string | null {
  if (!source.startsWith('mine/')) return path.join(REPO_ROOT, source);
  for (const folder of folders()) {
    const base = baseOf(folder), file = path.join(base, source.slice(`mine/${path.basename(base)}/`.length));
    if (nameOf(base, file) === source && inside(file, folder)) return file;
  }
  return null;
}

/** Who told it, when it is no note of a folder: the person (`remember`), or an agent (its tool `oracle_learn` writes there). */
export function toldBy(file: string | null): 'you' | 'agent' | null {
  if (!file) return null;
  return inside(file, path.join(REPO_ROOT, TOLD)) ? 'you' : inside(file, path.join(REPO_ROOT, 'ψ', 'memory', 'learnings')) ? 'agent' : null;
}

export interface Row { id: string; f: string; at: number }
/** The rows that were read from this folder. */
export function rowsOf(folder: string): Row[] {
  const start = `${nameOf(baseOf(folder), folder).replace(/\/$/, '')}/`;
  return sqlite.query(`SELECT id, source_file AS f, indexed_at AS at FROM oracle_documents
    WHERE created_by = 'mine' AND source_file >= ?1 AND source_file < ?2`).all(start, `${start.slice(0, -1)}0`) as Row[]; // 0 is the sign after /
}
/** How many notes are known now: files, not pieces. */
export const notesKnown = (): number => (sqlite.query('SELECT count(DISTINCT source_file) AS n FROM oracle_documents').get() as { n: number }).n;
