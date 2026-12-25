/**
 * Where the files of many rows lie, and which folders leave an index when the list changes. `fileOf` (folders.ts) reads the list again for each row, this
 * one once.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ArraConfig } from '@/arra/state.ts';
import { REPO_ROOT } from '@/config.ts';
import { baseOf, folders, inside } from './folders.ts';

export interface Place { folder: string; file: string }
/** For the name a row has (`source_file`): its file, and the folder it was read with. Null: no folder of the list has such a name. */
export function placesOf(): (name: string) => Place | null {
  const known = folders().map((folder) => { const base = baseOf(folder); return { folder, base, start: `mine/${path.basename(base)}/` }; });
  return (name) => {
    if (!name.startsWith('mine/')) return { folder: REPO_ROOT, file: path.join(REPO_ROOT, name) };
    for (const { folder, base, start } of known) {
      const file = path.join(base, name.slice(start.length));
      if (name.startsWith(start) && inside(file, folder)) return { folder, file };
    }
    return null;
  };
}

/** What lies in a folder that may not be opened looks as if it were gone, and is not. */
export function isGone(place: string): boolean {
  try { fs.statSync(place); return false; } catch (error) { return ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? ''); }
}

/** The part of arra.json that says which folders are read, and what their notes are called. */
export type List = Pick<ArraConfig, 'folders' | 'names'>;
/** The folders whose notes leave an index when another list holds: one that is not in it any more, and one whose notes have another name there. */
export function leaving(then: List, now: List): string[] {
  const base = ({ names }: List, folder: string) => names?.[folder] ?? folder;
  return (then.folders ?? []).filter((one) => !now.folders?.includes(one) || base(now, one) !== base(then, one));
}
