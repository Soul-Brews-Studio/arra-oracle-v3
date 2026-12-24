/** Taking something out again, as a person reads it: a thing that was told, or a whole folder. Each prints the line that brings it back. */
import fs from 'node:fs';
import { REPO_ROOT } from '@/config.ts';
import { folders } from './folders.ts';
import { forget, forgetThat, type NotForgotten } from './forget.ts';
import { asideDir } from './put-aside.ts';
import { whenFree } from './read-say.ts';
import { at, count, say, typed } from './say.ts';

/** The beginning of a note, enough to know which one it was. */
function beginning(text: string): string {
  const letters = [...text.replace(/\s+/g, ' ').trim()];
  return letters.length > 80 ? `${letters.slice(0, 77).join('')}...` : letters.join('');
}

export async function forgetThatCommand(): Promise<number> {
  const gone = await whenFree(forgetThat);
  if (!gone) { say('You told me nothing just now, and I showed you no note. Ask for it first, then type: arra forget that'); return 1; }
  if (!gone.aside) { say(`That note is a file of yours: ${at(gone.file)}. Change it or move it away, and I follow.`); return 1; }
  say(`Forgotten: ${beginning(gone.words)}`, 'To bring it back:', `   mv -n ${typed(gone.aside)} ${typed(gone.file)}`);
  return 0;
}

function whyNot(folder: string, { partOf, waitsFor }: NotForgotten): string[] {
  if (folder === REPO_ROOT) return [`${at(folder)} is where I keep what I am told, so I always read it. To take back the last thing: arra forget that`];
  if (partOf === REPO_ROOT) return [`${at(folder)} lies in ${at(REPO_ROOT)}, and I always read that. Move it out of there, and I follow.`];
  if (partOf) return [`${at(folder)} lies in ${at(partOf)}, which I read whole. Move it out, or leave out all of that:`, `   arra forget ${typed(partOf)}`];
  if (waitsFor) return [`${at(waitsFor)} has the same name. When ${at(folder)} goes I must read it again, and it is not there now. Try it when it is.`];
  return [`I do not read ${at(folder)}. My folders: ${folders().map(at).join(', ')}.`];
}

export async function forgetCommand(folder: string): Promise<number> {
  const gone = await whenFree(() => forget(folder));
  if (!gone.done) { say(...whyNot(folder, gone)); return 1; }
  const there = fs.existsSync(gone.folder), files = `${count(gone.missing, 'file')} ${gone.missing === 1 ? 'is' : 'are'}`;
  say(`${at(gone.folder)} is out: ${count(gone.notes, 'note')} less. Its files were not touched.`,
    ...(gone.missing ? [`   ${files} not there now. I kept the words in ${at(asideDir())}`] : []),
    `To bring it back${there ? '' : ', when it is there again'}:`, `   arra ${typed(gone.folder)}`);
  return 0;
}
