/** Notes from one machine to another, as a person reads it: `arra pack` here, `arra <file>` there (take-say.ts). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPO_ROOT } from '@/config.ts';
import type { LeftOut } from './left-out.ts';
import { pack, type Pack } from './pack.ts';
import { at, count, say, typed } from './say.ts';
import { noRoom } from './trouble.ts';

export const takeCommand = async (file: string): Promise<number> => (await import('./take-say.ts')).takeCommand(file);

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
function sayWhatStays(left: LeftOut, folder: string): void {
  const lines = left.lines(folder);
  if (lines.length) say('Stays here:', ...lines.map((line) => `   ${line}`));
}

export async function packCommand(named: string): Promise<number> {
  const folder = named || REPO_ROOT, there = fs.statSync(folder, { throwIfNoEntry: false });
  if (!there?.isDirectory()) {
    say(there ? `I pack folders, and ${at(folder)} is a file. The folder it lies in: arra pack ${typed(path.dirname(folder))}` : `There is no folder ${at(folder)}.`);
    return 1;
  }
  if (folder === path.parse(folder).root) { say('That is the whole disk. Name a folder of notes, or your home: arra pack ~'); return 1; }
  const home = process.env.HOME || os.homedir();
  let made: Pack;
  try { made = await pack(folder, home); } catch (error) {
    if (!noRoom(error)) throw error;
    say(`There is no room left for this file in ${at(home)}. Nothing was written.`);
    return 1;
  }
  if (!made.file) { say(`There is no note in ${at(folder)} that can be packed.`); sayWhatStays(made.left, folder); return 1; }
  say(`${at(made.file)}: ${count(made.notes, 'note')} of ${at(folder)}, ${size(made.bytes)}. Whoever has this file can read them.`);
  sayWhatStays(made.left, folder);
  say('Bring it to the other machine by AirDrop, on a stick, or so:', `   scp ${typed(made.file)} other-mac:`);
  say('There, type its place after `arra`. In the home folder that is:', `   arra ${typed(made.file)}`);
  return 0;
}
