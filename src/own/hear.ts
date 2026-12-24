/**
 * What somebody typed after `arra`, or at its prompt, and what it is. Nobody is asked back: what is no folder, no packed file and none of the
 * five words is a question.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type Heard =
  | { do: 'state' } | { do: 'again' } | { do: 'friend' } | { do: 'forget that' } | { do: 'help' }
  | { do: 'read' | 'take' | 'forget' | 'pack' | 'missing' | 'one file'; at: string }
  | { do: 'tell' | 'ask'; text: string };

/** The end of what `arra pack` makes. */
export const PACKED = '.arra-notes';
const QUESTION = /[?？]\s*$|(?:ไหม|มั้ย|หรือเปล่า|หรือยัง|อะไร|ที่ไหน|ตรงไหน|เมื่อไหร่|เมื่อไร|เท่าไหร่|เท่าไร|ใคร|ยังไง|อย่างไร|ทำไม)(?:ครับ|คะ|ค่ะ|นะ|\s)*$/u;
const TELL = [/^(?:please\s+)?(?:remember|note)(?:\s+that)?(?:\s*[:,]\s*|\s+)(\S.*)$/isu, /^(?:ช่วย)?(?:จำ|จด)(?:ไว้ว่า|ไว้|ว่า)?(?:\s*[:,]\s*|\s+|(?<=ว่า))(\S.*)$/su];

/** A path as a person gives it: with ~, in quotes, or as Finder drops it into a terminal (`My\ Notes`). */
export function placeOf(text: string, cwd: string, home: string): string {
  const bare = text.trim().replace(/^(['"])(.*)\1$/s, '$2').replace(/\\(.)/g, '$1');
  return path.resolve(cwd, bare === '~' ? home : bare.startsWith('~/') ? path.join(home, bare.slice(2)) : bare);
}
const looksLikePath = (text: string) => /^(?:~|\.{1,2})?\/\S*$|^~$/.test(text.trim()) && !text.trim().includes(' ');

export function hear(text: string, { cwd = process.cwd(), home = process.env.HOME || os.homedir() } = {}): Heard {
  const said = text.trim();
  if (!said) return { do: 'state' };
  const word = said.toLowerCase();
  if (word === 'again' || word === 'friend' || word === 'forget that' || word === 'help') return { do: word };
  const at = placeOf(said, cwd, home), there = fs.statSync(at, { throwIfNoEntry: false });
  if (there?.isDirectory()) return { do: 'read', at };
  if (there?.isFile()) return at.endsWith(PACKED) ? { do: 'take', at } : { do: 'one file', at };
  const [, verb, rest = ''] = /^(pack|forget)(?:\s+(.*))?$/is.exec(said) ?? [];
  if (verb) {
    const named = placeOf(rest || '.', cwd, home);
    if (rest ? fs.existsSync(named) || looksLikePath(rest) || verb.toLowerCase() === 'forget' && !rest.includes(' ') : verb.toLowerCase() === 'pack') return { do: verb.toLowerCase() as 'pack' | 'forget', at: rest ? named : '' };
  }
  if (looksLikePath(said) || said.endsWith(PACKED)) return { do: 'missing', at };
  const told = QUESTION.test(said) ? undefined : TELL.map((form) => form.exec(said)?.[1]).find(Boolean);
  return told ? { do: 'tell', text: told.trim() } : { do: 'ask', text: said };
}
