/**
 * The made-up lives that `arra friend` is measured with: what a person wrote down and told over a year, and what is asked later. `<life>.jsonl` holds
 * the notes, `<life>-questions.jsonl` the questions, each with its key. tests/unit/own/friend/keys.test.ts holds every key against the notes.
 *
 * Who sets a limit or a rule of the answer (src/own/ask.ts, voice.ts) looks at the questions of the `open` lives only: the numbers of the others say what to
 * expect of notes that nobody tuned for, so the report never prints their questions, and gives them lines of their own.
 *
 *   kept     is kept back now. The author of the first trial had looked at them for the last rules, not for the first ones
 *   unseen   was written when those rules were finished, and nobody who set one has looked. Whoever does writes a new life, and calls this one `open`
 */
import fs from 'node:fs';
import path from 'node:path';

export const LIVES = {
  family: 'open', // short things in two languages
  'print-shop': 'open', // a page each week, all of one shape
  landlady: 'open', // many facts of one shape about different people: rents, phone numbers, door codes
  'guest-house': 'kept',
  'coffee-shop': 'kept', // half of it changed since
  coach: 'unseen', // short facts of one shape, a third of them changed since
  'old-house': 'unseen', // long pages about five things each
} as const;
export type Life = keyof typeof LIVES;
export type Mark = (typeof LIVES)[Life];
export const LIFE_NAMES = Object.keys(LIVES) as Life[];

/** How it is asked: in the words of the note, in other words, in the other language, about what changed since, about what was never told. */
export type Kind = 'plain' | 'otherwords' | 'otherlang' | 'changed' | 'none';
export interface Note { id: string; date: string; text: string }
export interface Question {
  id: string;
  kind: Kind;
  q: string;
  /** The note that answers it. Null: nobody ever told that. */
  answer: string | null;
  /** The words of that note that are the answer: a page about five things is no answer until these stand on the screen. */
  says?: string;
  /** `changed`: the note that said it before, and holds no more. */
  old?: string;
  /** `none`: a note about the same person or thing, which does not say this. */
  near?: string;
}

const lines = <T>(file: string): T[] =>
  fs.readFileSync(path.join(import.meta.dir, file), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as T);
/** By their day, the oldest first. */
export const notesOf = (life: Life): Note[] => lines<Note>(`${life}.jsonl`).sort((a, b) => a.date.localeCompare(b.date));
export const questionsOf = (life: Life): Question[] => lines<Question>(`${life}-questions.jsonl`);

/** What came last is told with `remember`; the older notes lie in a folder as dated files. */
const TOLD = 8;
export function splitNotes(life: Life): { written: Note[]; told: Note[] } {
  const all = notesOf(life);
  return { written: all.slice(0, -TOLD), told: all.slice(-TOLD) };
}
/** The questions about what was told: they say whether it is still there the day after. */
export function questionsOfTold(life: Life): Question[] {
  const told = new Set(splitNotes(life).told.map((note) => note.id));
  return questionsOf(life).filter(({ answer }) => answer !== null && told.has(answer));
}
