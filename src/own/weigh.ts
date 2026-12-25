/** The notes that were found, beside the question: what each of them can say, how far that is from what was asked, how sure. */
import { heldOf, passagesOf, type Passage } from './best-line.ts';
import { dayOf } from './day-of-note.ts';
import { fileOf, toldBy } from './folders.ts';
import { farFrom, meaningsOf, type Meaning } from './how-near.ts';
import { isSameFact } from './newer-note.ts';
import { wordsOf, type Hit, type Results } from './search.ts';
import { wordStems } from './small-words.ts';
import { toneOf, type Signs, type Tone } from './voice.ts';

/** Of so many long notes each passage is compared by its meaning: with three the answer is missed now and then, five find no more. */
const LONG_ONES = 4;
/** Of two passages that are equally near the one with the words of the question is meant: all of them are worth this much. */
const WORDS = 0.1;

/** Words of a note that can be said, beside the question. */
export interface Beside extends Passage {
  id: string;
  source: string;
  file: string | null;
  /** Who told it, when it is no note of a folder. */
  told: ReturnType<typeof toldBy>;
  /** When the note was written. */
  at: number;
  /** The part of the question's words that stands in them, 0 to 1. */
  held: number;
  /** The part of them that stands anywhere in the note. */
  inNote: number;
  /** Only while an embedder answers. */
  meaning?: Meaning;
  distance?: number;
}
export interface Weighed extends Beside { signs: Signs; tone: Tone }

/** What was told twice, or stands in two copies of a page, is said once: as the newest note says it. */
function onceEach(said: Beside[]): Beside[] {
  const newest = new Map<string, Beside>();
  for (const one of said) {
    const words = one.text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(' ') ?? one.text, known = newest.get(words);
    if (!known || one.at > known.at) newest.set(words, one);
  }
  return said.filter((one) => [...newest.values()].includes(one));
}

/** Everything these notes can say, in the order of the search. An embedder that went away after it is `away`, too. */
export async function besideQuestion(question: string, { hits, by }: Results): Promise<{ said: Beside[]; by: Results['by'] }> {
  const asked = wordStems(question);
  const said = onceEach(hits.flatMap((hit) => {
    const text = wordsOf(hit), file = fileOf(hit.source_file);
    const note = { id: hit.id, source: hit.source_file, file, told: toldBy(file), at: dayOf(hit.id, file), inNote: heldOf(wordStems(text), asked) };
    return passagesOf(text, asked).map((one): Beside => ({ ...one, ...note, held: heldOf(one.words, asked) }));
  }));
  if (by !== 'meaning') return { said, by };
  const long = [...new Set(said.filter(({ whole }) => !whole).map(({ id }) => id))].slice(0, LONG_ONES);
  const compared = said.filter(({ whole, id }) => whole || long.includes(id));
  try {
    const { asked: meant, given } = await meaningsOf(question, compared.map(({ text }) => text));
    for (const [n, one] of compared.entries()) Object.assign(one, { meaning: given[n], distance: farFrom(meant, given[n]!) });
    return { said, by };
  } catch { return { said, by: 'away' }; }
}

const far = ({ distance = 1, held }: Beside) => distance - WORDS * held;
const nearestFirst = <T extends Beside>(all: T[]): T[] => [...all].sort((one, other) => far(one) - far(other));

/** The tone of each. Only the nearest of all can be ahead of the others; the same fact at another time is no other thing. */
export function weigh(said: Beside[], model?: string): Weighed[] {
  const nearest = nearestFirst(said)[0], holders = new Set(said.filter(({ held }) => held === 1).map(({ id }) => id)).size;
  const others = said.filter((one) => one !== nearest && !isSameFact(one, nearest!, model));
  const ahead = Math.min(...others.map(({ distance = 1 }) => distance)) - (nearest?.distance ?? 1);
  return said.map((one) => {
    const signs = { distance: one.distance, ahead: one === nearest ? ahead : 0, held: one.held, inNote: one.inNote, holders, whole: one.whole };
    return { ...one, signs, tone: toneOf(signs, model) };
  });
}

/** Of each note the words that come nearest, and the nearest note first. */
export const bestOfEach = (all: Weighed[]): Weighed[] => {
  const seen = new Set<string>();
  return nearestFirst(all).filter(({ id }) => !seen.has(id) && seen.add(id));
};
