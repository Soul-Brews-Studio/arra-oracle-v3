/** The notes that were found, beside the question: what each of them can say, how far that is from what was asked, how sure. */
import { heldOf, passagesOf, type Passage } from './best-line.ts';
import { dayOf } from './day-of-note.ts';
import { fileOf, toldBy } from './folders.ts';
import { farFrom, farWithTitles, meaningsOf, type Meaning } from './how-near.ts';
import { isSameFact } from './newer-note.ts';
import { firstWords, wordsOf, type Hit, type Results } from './search.ts';
import { wordStems } from './small-words.ts';
import { titleOf } from './title.ts';
import { toneOf, type Signs, type Tone } from './voice.ts';

/** So many notes are laid beside the question. */
const NOTES = 10;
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
  /** How far its note lies from the question, with its name. It orders the notes; how sure an answer is goes by `distance`: the limits were measured with that. */
  noteFar?: number;
  /** How far the nearest piece of all that the search found lies from the question. */
  nearestPiece?: number;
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

/**
 * The notes that come nearest when it is said which note each is from, and how far that is. A told note has no title: its file has only the day for a name.
 * All of them or none: two kinds of distance make no order. Without it, the first ones of the search.
 */
async function nearestNotes(question: string, asked: Set<string>, { hits, by }: Results): Promise<{ hits: Hit[]; noteFar?: Map<string, number> }> {
  if (by !== 'meaning') return { hits: hits.slice(0, NOTES) };
  const all = hits.map((hit) => ({ hit, title: toldBy(fileOf(hit.source_file)) ? '' : titleOf(hit.source_file, firstWords(hit.source_file)), text: wordsOf(hit) }));
  const given = all.length > 1 && all.some(({ title }) => title) ? await farWithTitles(question, all).catch(() => null) : null;
  if (!given) return { hits: hits.slice(0, NOTES) };
  const noteFar = new Map(all.map(({ hit, title, text }, n) => [hit.id, given[n]! - WORDS * heldOf(wordStems(`${title} ${text}`), asked)]));
  return { hits: [...hits].sort((one, other) => noteFar.get(one.id)! - noteFar.get(other.id)!).slice(0, NOTES), noteFar };
}

/** Of the notes found by their words only it is not known. */
const nearestOf = (hits: Hit[]): number | undefined => {
  const all = hits.flatMap(({ distance }) => (typeof distance === 'number' ? [distance] : []));
  return all.length ? Math.min(...all) : undefined;
};

/** Everything these notes can say, the nearest note first. An embedder that went away after the search is `away`, too. */
export async function besideQuestion(question: string, found: Results): Promise<{ said: Beside[]; by: Results['by'] }> {
  const { by } = found, asked = wordStems(question), { hits, noteFar } = await nearestNotes(question, asked, found);
  const nearestPiece = nearestOf(found.hits);
  const said = onceEach(hits.flatMap((hit) => {
    const text = wordsOf(hit), file = fileOf(hit.source_file);
    const known = { id: hit.id, source: hit.source_file, file, told: toldBy(file), at: dayOf(hit.id, file) };
    const note = { ...known, inNote: heldOf(wordStems(text), asked), noteFar: noteFar?.get(hit.id), nearestPiece };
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
    const { distance, held, inNote, whole, nearestPiece } = one;
    const signs = { distance, ahead: one === nearest ? ahead : 0, held, inNote, holders, whole, nearestPiece };
    return { ...one, signs, tone: toneOf(signs, model) };
  });
}

/** Of each note the words that come nearest, and the nearest note first. */
export const bestOfEach = (all: Weighed[]): Weighed[] => {
  const seen = new Set<string>(), best = nearestFirst(all).filter(({ id }) => !seen.has(id) && seen.add(id));
  return best.every(({ noteFar }) => noteFar !== undefined) ? best.sort((one, other) => one.noteFar! - other.noteFar!) : best;
};
