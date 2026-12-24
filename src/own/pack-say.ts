/** Notes from one machine to another, as a person reads it: `arra pack` here, `arra <file>` there. */
import path from 'node:path';
import { ORACLE_DATA_DIR, REPO_ROOT } from '@/config.ts';
import { setUpMeaning } from './meaning.ts';
import { pack } from './pack.ts';
import { bringUpToDate, howISearch } from './read-say.ts';
import { at, count, say } from './say.ts';
import { take } from './take.ts';

export async function takeCommand(file: string): Promise<number> {
  const got = await take(file), read = (await bringUpToDate(REPO_ROOT, true))!.find((one) => one.folder === REPO_ROOT)!, model = await setUpMeaning();
  say(`${count(got.notes, 'note')} from ${got.machine}: ${[`${got.fresh} new`, `${got.same} already here`, ...(got.changed ? [`${got.changed} changed there (the older ones: ${at(path.join(ORACLE_DATA_DIR, 'put-aside'))})`] : []), ...(got.beside.length ? [`${got.beside.length} changed here too (yours stays; the other lies beside it: ${got.beside[0]})`] : [])].join(', ')}.`,
    `   They lie in ${at(got.folder)} and are read (${count(read.files, 'note')} in ${at(REPO_ROOT)} now).`, ...(got.leftOut.length ? [`   Stayed on ${got.machine}: ${got.leftOut.join('; ')}.`] : []), howISearch(model));
  return 0;
}

export async function packCommand(folder: string): Promise<number> {
  const from = folder || REPO_ROOT, made = await pack(from, process.env.HOME!);
  if (!made.notes) { say(`There is no note in ${at(from)} that can be packed.`, ...(made.left.length ? [`   Stays here: ${made.left.join('; ')}.`] : [])); return 1; }
  say(`${at(made.file)}: ${count(made.notes, 'note')} of ${at(from)}, ${Math.ceil(made.bytes / 1024)} KB.`, ...(made.left.length ? [`   Stays here: ${made.left.join('; ')}.`] : []), 'Bring that file to the other machine and type there: arra ' + path.basename(made.file)); return 0;
}
