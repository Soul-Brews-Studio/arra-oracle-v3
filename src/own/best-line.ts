/**
 * What can be said of a note: a short one as a whole, a longer one by its passages. A page with ten things on it is near to
 * no question as a whole; each of its passages is as near as if it were a note of its own.
 */
import { ROOM, sentencesOf, type Sentence } from './read-out.ts';
import { wordStems } from './small-words.ts';

/** Letters of a heading that may stand before the words. */
const TITLE = 60;
/** Lines shorter than this (a shopping list) do not all begin a passage: the one before them holds them. */
const SHORT_LINE = 30;

/** Words that can be said as an answer, at most about 220 letters. `whole`: the note says no more than this. */
export interface Passage { text: string; words: Set<string>; whole: boolean }

/**
 * The passages of a note, the last one first: of those that hold the same words it is the one that begins with them. The
 * heading stands before one when it adds a word that was asked for.
 */
export function passagesOf(note: string, asked: Set<string>): Passage[] {
  const all = sentencesOf(note), text = all.map((one) => one.glue + one.text).join('') || note.trim().slice(0, ROOM);
  if (text.length <= ROOM) return text ? [{ text, words: wordStems(text), whole: true }] : [];
  return beginnings(all).reverse().map((at) => {
    const { text: words, under } = all[at]!, own = heldOf(wordStems(words), asked);
    const title = under.length <= TITLE && heldOf(wordStems(`${under} ${words}`), asked) > own ? `${under}: ` : '';
    const said = title + readFrom(all, at, ROOM - title.length).text;
    return { text: said, words: wordStems(said), whole: false };
  });
}

/** The part of the words asked for that stands among these, 0 to 1. */
export function heldOf(words: Set<string>, asked: Set<string>): number {
  return asked.size ? [...asked].filter((word) => words.has(word)).length / asked.size : 0;
}

/** The sentences that begin a passage. A heading does not: it is read with what stands below it, when anything does. */
function beginnings(all: Sentence[]): number[] {
  const onlyHeadings = all.every(({ kind }) => kind === 'heading'), out: number[] = [];
  let read = 0, since = 0; // up to where the last passage goes, and how many letters ago it began
  for (const [at, { kind, text }] of all.entries()) {
    if (kind === 'heading' && !onlyHeadings) continue;
    if (at >= read || since >= SHORT_LINE) { out.push(at); read = readFrom(all, at, ROOM).to; since = 0; }
    since += text.length;
  }
  return out;
}

/**
 * This sentence and what follows of the same paragraph, as far as there is room: the answer is often in the next one. What
 * ends with a colon goes on with the list below it.
 */
function readFrom(all: Sentence[], at: number, room: number): { text: string; to: number } {
  const from = all[at]!.goesOn ? at - 1 : at; // the middle of a long sentence, with the part before it
  let text = all[from]!.text, led = false, to = from + 1;
  for (; to < all.length; to++) {
    const last = all[to - 1]!, next = all[to]!;
    led = last.text.endsWith(':') || last.kind === 'heading' || (led && next.block === last.block);
    const same = next.line === last.line || (next.kind === 'text' && next.block === last.block);
    if (!(same || led) || next.kind === 'heading' || text.length + next.glue.length + next.text.trimEnd().length > room) break;
    text += next.glue + next.text;
  }
  return { text: `${all[from]!.goesOn ? '… ' : ''}${text.trim()}${all[to]?.goesOn ? ' …' : ''}`, to };
}
