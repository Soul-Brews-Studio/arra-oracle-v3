/**
 * What somebody typed after `arra`, or at its prompt, and what it is. Nobody is asked back: what is clearly a folder, a packed file or one of the few words
 * is taken for that, and everything else is a question. In doubt it is a question too: a question changes nothing, and its answer shows how it was heard.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nearest } from './near-word.ts';

export type Heard =
  | { do: 'help' }
  | { do: 'state' | 'forget that' | 'small talk' }
  | { do: 'again'; back?: true; tidy?: true; all?: true }
  | { do: 'friend'; words?: string }
  | { do: 'read' | 'take' | 'forget' | 'pack' | 'missing' | 'one file'; at: string }
  /** An empty text: `remember` alone. */
  | { do: 'tell'; text: string }
  /** `near`: what else could have been meant, as it is typed after `arra`. */
  | { do: 'ask'; text: string; near?: string };

export interface Around { cwd?: string; home?: string; /** The names of the older commands, to say when one is near. */ commands?: readonly string[] }

/** The end of what `arra pack` makes. */
export const PACKED = '.arra-notes';

const OURS = 'remember|forget|again|pack|friend';
/** Whole lines that are one of our words; in Thai only what cannot be anything else. */
const LINES: Array<[line: RegExp, heard: Heard]> = [
  [/^(?:help|--help|-h|ช่วยด้วย|วิธีใช้)$/, { do: 'help' }],
  [new RegExp(`^help (?:${OURS})$|^(?:${OURS}) (?:--help|-h)$|^(?:pack|friend) .* (?:--help|-h)$`), { do: 'help' }], // what is told may end like that
  [/^(?:again|(?:เริ่ม|อ่าน)ใหม่(?:ทั้งหมด)?)$/, { do: 'again' }],
  [/^again (?:--)?back$/, { do: 'again', back: true }],
  [/^again (?:--)?all$/, { do: 'again', all: true }],
  [/^again (?:--)?tidy$/, { do: 'again', tidy: true }],
  [/^forget (?:that|this|it)(?: one| note)?$/, { do: 'forget that' }],
  [/^ลืม(?:อัน|เรื่อง)(?:นั้น|นี้)(?:ไป|เลย|ที|นะ|ครับ|ค่ะ)*$/, { do: 'forget that' }],
];
/** What people say to somebody who is there. Searched for, it would bring up whatever note lies nearest to nothing. */
const SMALL_TALK = /^(?:oh|ah|hm+|hi|hello|hey|ok(?:ay)?|thanks|thank you|cool|lol|โอ้?|อ๋อ|อืม+|โอเค|หวัดดี|สวัสดี|ขอบคุณ|ไง)(?:ครับ|คับ|ค่ะ|คะ|จ้า|นะ|\s)*$/;
function ourWord(said: string): Heard | undefined {
  const line = said.toLowerCase().replace(/\s+/g, ' ').replace(/[ .!]+$/, '');
  const friend = /^friend((?: (?:me|--[a-z]+))*)$/.exec(line);
  if (friend) return { do: 'friend', ...(friend[1] && { words: friend[1].trim() }) };
  return SMALL_TALK.test(line) ? { do: 'small talk' } : LINES.find(([form]) => form.test(line))?.[1];
}

/** Only quotes around all of it: `"Yes" is left, right is "No"` begins and ends with others. */
const unquoted = (text: string) => text.trim().replace(/^(?:"([^"]*)"|'([^']*)'|“([^“”]*)”)$/, '$1$2$3').trim();

/**
 * A path as a person gives it: with ~, in quotes, or as Finder drops it into a terminal (`My\ Notes`). A Mac finds ~/Notes under ~/notes too: then it is
 * named as it stands on the disk, or one folder would be read under two names.
 */
export function placeOf(text: string, cwd: string, home: string): string {
  const bare = unquoted(text).replace(/\\(.)/g, '$1');
  const full = path.resolve(cwd, bare === '~' ? home : bare.startsWith('~/') ? path.join(home, bare.slice(2)) : bare);
  const plain = (name: string) => name.normalize('NFC').toLowerCase();
  try { const there = fs.realpathSync.native(full); return plain(there) === plain(full) ? there : full; } catch { return full; }
}

type Kind = 'folder' | 'file' | 'none';
function kindOf(place: string): Kind {
  try { return fs.statSync(place).isDirectory() ? 'folder' : 'file'; } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EACCES' ? 'folder' : 'none'; // a closed one: reading it says so
  }
}
/** Written as a path: also `/a/My\\ file.png`, as it is dropped here. (`/` and bare spaces: only with the end of a file, or where its folder is there.) */
function isPath(said: string, at: string): boolean {
  if (/^(?:~|\.{1,2})(?:\/|$)|^\/(?:\\.|[^\s\\])*$|^\/.+\/.*\.[a-z\d-]{2,11}$/i.test(said)) return true;
  return said.startsWith('/') && path.dirname(at) !== '/' && fs.existsSync(path.dirname(at));
}
/** A bare word names a folder only as it is written there: `music` in a home with a folder Music is a question. */
const isNamed = (said: string, at: string) => /[/~]|^\.{1,2}$/.test(said) || path.basename(at).normalize('NFC') === said.normalize('NFC');

function aPlace(said: string, cwd: string, home: string): Heard | undefined {
  const at = placeOf(said, cwd, home), kind = kindOf(at);
  if (kind === 'folder' && isNamed(said, at)) return { do: 'read', at };
  if (kind === 'file' && /[/~.]/.test(said)) return { do: at.endsWith(PACKED) ? 'take' : 'one file', at };
  return kind === 'none' && (isPath(said, at) || (said.endsWith(PACKED) && !/\s/.test(said))) ? { do: 'missing', at } : undefined;
}

/** `pack`, `forget`, `read` or `add`, and a folder. `pack` alone means your own arra. */
function wordAndPlace(said: string, cwd: string, home: string): Heard | undefined {
  const [, word = '', named = ''] = /^(pack|forget|read|add|แพ็[คก]|ลืม|อ่าน)(?:\s+(.+))?$/isu.exec(said) ?? [];
  const what = /^(?:pack|แพ็)/i.test(word) ? 'pack' : /^(?:forget|ลืม)$/i.test(word) ? 'forget' : 'read';
  if (!word || !named) return word && what === 'pack' ? { do: 'pack', at: '' } : undefined;
  const at = placeOf(named, cwd, home), kind = kindOf(at), bare = unquoted(named);
  if (kind === 'folder' && isNamed(bare, at)) return { do: what, at };
  if (what === 'forget') return isPath(bare, at) ? { do: 'forget', at } : undefined; // it may be gone from the disk
  if (kind === 'file' && /[/~.]/.test(bare)) return { do: what === 'pack' ? 'pack' : 'one file', at };
  return isPath(bare, at) || (what === 'pack' && !/\s/.test(bare)) ? { do: 'missing', at } : undefined;
}

const ASKS = /[?？]\s*$/u;
const THAI_QUESTION = 'ไหม|มั้ย|(?:หรือ|รึ)(?:เปล่า|ยัง)|อะไร|ไหน|เมื่อไหร่|เมื่อไร|เท่าไหร่|เท่าไร|ใคร|ยังไง|อย่างไร|ทำไม|กี่\\S{1,6}|บ้าง';
const ASKS_IN_THAI = new RegExp(`(?:${THAI_QUESTION})(?:ครับ|คะ|ค่ะ|นะ|\\s)*$`, 'u');

const FORGET_NOT = 'don[’\']?t\\s+forget';
/** จำ, จด and บันทึก, with what makes them softer. A soft word ends where the next letter carries no mark: ที, but not the beginning of ที่. */
const THAI_KEEP = '(?:ช่วย|ฝาก)?(?:จำ|จด|บันทึก)', SOFT = '(?:(?:หน่อย|ด้วย|ที|นะ)(?![\\u0E31\\u0E34-\\u0E3A\\u0E47-\\u0E4E]))*';
/** These words are for keeping and nothing else: only a question mark at the end makes a question of them. */
const KEEP = [
  new RegExp(`^(?:remember|note|${FORGET_NOT})(?:\\s+that\\s+|\\s*:\\s*)(.+)$`, 'isu'),
  new RegExp(`^${THAI_KEEP}(?:(?:ไว้|ให้)${SOFT}ว่า|(?:ไว้)?\\s*:)\\s*(.+)$`, 'su'),
];
/** With these a question can begin too. */
const KEEP_OR_ASK = [
  new RegExp(`^(?:remember|${FORGET_NOT})[\\s,]+(.+)$`, 'isu'),
  new RegExp(`^${THAI_KEEP}(?:ไว้${SOFT}\\s*|${SOFT}ว่า\\s*)(.+)$`, 'su'),
  new RegExp(`^(?:ช่วย|ฝาก)?(?:จำ|จด)${SOFT}\\s+(.+)$`, 'su'), // not บันทึก: with a space after it it is the word for a record
];
const KEEP_WHAT = new RegExp(`^remember(?:\\s+that)?\\s*:?$|^${THAI_KEEP}(?:ไว้(?:ว่า)?|ว่า)$`, 'iu');

/** The words that are to be kept. Empty: nothing was said to keep. Undefined: it is no such sentence. */
function told(said: string): string | undefined {
  if (KEEP_WHAT.test(said)) return '';
  if (ASKS.test(said)) return undefined;
  const words = (forms: RegExp[]) => forms.map((form) => form.exec(said)?.[1]).find(Boolean);
  return words(KEEP) ?? (ASKS_IN_THAI.test(said) ? undefined : words(KEEP_OR_ASK));
}

const PLEASE = /^please[\s,]+(?=\S)/i;
/** What people say before a question; it would be searched for like the rest. */
const COURTESY = /^(?:(?:please|ask|tell me)[\s,:]+|(?:ช่วย)?บอก(?:หน่อย|ที)(?:ว่า)?\s*)+(?=\S)/iu;
/** How a word of ours is typed, when it is said as what may have been meant. */
const TYPED = new Map([['remember', 'remember "..."'], ['forget', 'forget that'], ...['again', 'pack', 'friend', 'help'].map((word) => [word, word] as const)]);
function nearTo(question: string, commands: readonly string[]): string | undefined {
  const [first = '', ...more] = question.toLowerCase().split(/\s+/);
  if (more.length) { // only what costs something when it was misheard: a note that is not kept, or not taken out
    const meant = first === 'forget' ? first : first.startsWith('re') ? nearest(first, ['remember']) : undefined;
    return meant && TYPED.get(meant);
  }
  const name = TYPED.has(first) ? first : nearest(first, [...TYPED.keys(), ...commands]);
  return name && (TYPED.get(name) ?? name);
}

export function hear(text: string, { cwd = process.cwd(), home = process.env.HOME || os.homedir(), commands = [] }: Around = {}): Heard {
  const said = unquoted(text).replace(PLEASE, '');
  if (!said) return { do: 'state' };
  const clear = ourWord(said) ?? aPlace(said, cwd, home) ?? wordAndPlace(said, cwd, home);
  if (clear) return clear;
  const keep = told(said);
  if (keep !== undefined) return { do: 'tell', text: unquoted(keep) };
  const question = said.replace(COURTESY, ''), near = nearTo(question, commands);
  return { do: 'ask', text: question, ...(near && { near }) };
}
