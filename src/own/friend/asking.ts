/**
 * Asks the questions of one life and writes down what a person would have seen, by the ids of its notes. Whom it asks is handed in: the made-up arra
 * (live.ts), or in the tests one that fails on purpose.
 */
import fs from 'node:fs';
import type { Answer, Found } from '../ask.ts';
import { notesOf, type Life, type Question } from './lives.ts';

/** A note that nobody told in this life. */
export const STRANGER = '?';

export interface Asked {
  life: Life;
  question: Question;
  level: Answer['level'];
  by: Answer['by'];
  /** The notes that were shown, the one said first in front. */
  shown: string[];
  /** Shown with one of them: the version before it, or a newer one much like it. */
  beside: string[];
  /** The words that stood first on the screen. */
  line: string;
}
/** One life at its three moments. */
export interface Round {
  life: Life;
  /** About what was told, by the process that told it. */
  atOnce: Asked[];
  /** Everything, by another process: closed and opened again. */
  dayAfter: Asked[];
  /** About what was told, after `arra again` threw the index away. Missing: that was not measured. */
  afterAgain?: Asked[];
}

/** `newer`: a later note that is shown below one that may have changed since. */
type Shown = Found & { newer?: Found };

const oneLine = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim();
/** Which note of this life lies in the file that was shown. */
function idIn(life: Life): (note: Found) => string {
  const notes = notesOf(life).map(({ id, text }) => ({ id, text: oneLine(text) }));
  return ({ file }) => {
    const text = file && fs.existsSync(file) ? oneLine(fs.readFileSync(file, 'utf8')) : '';
    return notes.find((note) => text.includes(note.text))?.id ?? STRANGER;
  };
}

export async function askAll(life: Life, questions: Question[], ask: (question: string) => Promise<Answer>): Promise<Asked[]> {
  const idOf = idIn(life), out: Asked[] = [];
  for (const question of questions) {
    const { level, by, notes } = await ask(question.q);
    const beside = (notes as Shown[]).flatMap((note) => [note.before, note.newer]).filter((note) => note !== undefined);
    out.push({ life, question, level, by, shown: notes.map(idOf), beside: beside.map(idOf), line: notes[0]?.line ?? '' });
  }
  return out;
}
