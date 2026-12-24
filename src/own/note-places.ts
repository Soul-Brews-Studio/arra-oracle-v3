/** Where the files of many rows lie, and which rows go when the list of folders changes. `fileOf` (folders.ts) reads the list again for each row, this once. */
import path from 'node:path';
import { REPO_ROOT } from '@/config.ts';
import { baseOf, folders, rowsOf, type Row } from './folders.ts';

export const inside = (place: string, folder: string): boolean => place === folder || place.startsWith(folder.endsWith('/') ? folder : `${folder}/`);

export interface Place { folder: string; file: string }
/** For the name a row has (`source_file`): its file, and the folder it was read with. Null: no folder of the list has such a name. */
export function placesOf(all: string[] = folders()): (name: string) => Place | null {
  const known = all.map((folder) => { const base = baseOf(folder, all); return { folder, base, start: `mine/${path.basename(base)}/` }; });
  return (name) => {
    if (!name.startsWith('mine/')) return { folder: REPO_ROOT, file: path.join(REPO_ROOT, name) };
    for (const { folder, base, start } of known) {
      const file = path.join(base, name.slice(start.length));
      if (name.startsWith(start) && inside(file, folder)) return { folder, file };
    }
    return null;
  };
}

/** The folders whose rows go when the list changes: one that is not in it any more, and one that gets another name by it (of two called `notes`). */
export const leaving = (then: string[], now: string[]): string[] => then.filter((one) => !now.includes(one) || baseOf(one, now) !== baseOf(one, then));
export const rowsLeaving = (then: string[], now: string[]): Row[] => leaving(then, now).flatMap((one) => rowsOf(one, then));
