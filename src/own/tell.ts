/**
 * `remember ...`: one small file in `~/arra/told/`, with the day and its first words as its name and nothing in it but what was said. It is read like every
 * other file, so there is one road for all notes, and whoever opens the folder can read, change or move what was told.
 *
 * No index is opened and no setting is checked here: what was said is a file before anything else can go wrong.
 */
import fs from 'node:fs';
import path from 'node:path';
import { slugifyTitle } from '@/util/slug.ts';
import { ownPlace, today } from './place-and-day.ts';
import { at } from './say.ts';
import { wordStems } from './small-words.ts';
import { Refused } from './trouble.ts';

export const TOLD = 'told';

/** Spaces, line ends and a capital at the start make no other words. Capitals further on do: a password told again with them is another one. */
function plain(text: string): string {
  const one = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  return one.charAt(0).toLowerCase() + one.slice(1);
}
const wordsIn = (file: string): string => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const says = (file: string, text: string) => plain(wordsIn(file)) === plain(text);
const written = (file: string) => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;

/** Was something else told about it since? "with Muai", "with Ton", "with Muai": the key went back, and that is news. */
function newsSince(file: string, text: string, all: string[]): boolean {
  const about = wordStems(text), then = written(file);
  return all.some((one) => written(one) > then && [...wordStems(wordsIn(one))].some((word) => about.has(word)));
}

/** A whole note or none: what a full disk cut short is taken away again. False: a file of this name is there. */
function write(file: string, text: string): boolean {
  let to: number;
  try { to = fs.openSync(file, 'wx'); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  }
  try { fs.writeFileSync(to, text); fs.fsyncSync(to); } catch (error) { fs.unlinkSync(file); throw error; } finally { fs.closeSync(to); }
  return true;
}

/** What an agent keeps for the person lies apart from what the person told: whoever reads an answer must know whose words these are (folders.ts, `toldBy`). */
const BY_AGENTS = 'ψ/memory/learnings';

/** `again`: these words lie there already, in this file. */
export function tell(text: string, by: 'you' | 'agent' = 'you'): { file: string; again: boolean } {
  const dir = path.join(ownPlace(), by === 'agent' ? BY_AGENTS : TOLD), name = slugifyTitle(text.trim(), 50) || 'note';
  if (fs.lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) { // no link is followed when notes are read (walk.ts)
    throw new Refused(`${at(dir)} is a link, and I would not find in there what you tell me. Put the folder itself there, or make all of ${at(ownPlace())} the link.`);
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const all = fs.readdirSync(dir).filter((one) => /\.(?:md|txt)$/i.test(one)).map((one) => path.join(dir, one));
  const same = all.filter((file) => path.basename(file).normalize('NFC').includes(name.normalize('NFC')) && says(file, text));
  const last = same.sort((a, b) => written(a) - written(b)).at(-1);
  if (last && !newsSince(last, text, all)) return { file: last, again: true };
  for (let n = 1; ; n++) {
    const file = path.join(dir, `${today()}_${name}${n > 1 ? `-${n}` : ''}.md`);
    if (write(file, `${text.trim()}\n`)) return { file, again: false };
    if (!same.includes(file) && says(file, text)) return { file, again: true }; // told in another window at this moment
  }
}
