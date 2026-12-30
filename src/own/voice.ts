/**
 * How sure an answer is, which of two notes about one thing is said first, and how a day is said: decided here and
 * nowhere else, from numbers alone.
 *
 * Measured on 276 questions to short notes, 242 to the same facts on pages and 118 to documents. Each limit stands where
 * its curve turns: of the sure answers that a wider `note` or `passage` adds, one in five is wrong, of those that a smaller
 * `ahead` adds, half; a wider `near` finds one thing more, and says of ten that were never told that something comes near.
 *
 * `piece` was measured on 370 questions to 15,962 real notes. Among so many, some passage comes near to every question. A passage
 * counts only when it is this near itself, or a piece of any note is: then half of what was never told is told from the rest, and
 * of 100 right notes 3 are lost. A wider limit tells fewer apart; a smaller one loses facts that stand among others on a page.
 */

/** How sure: a note says it, something comes near, or there is no note about it. */
export type Tone = 'sure' | 'unsure' | 'nothing';

/** What is known of the words of a note beside a question. */
export interface Signs {
  /** 0: the same meaning, 1: nothing in common. Missing: they were compared by their words only. */
  distance?: number;
  /** How much farther the nearest words about something else lie. */
  ahead: number;
  /** The part of the question's words that stands in them, 0 to 1. */
  held: number;
  /** The part of them that stands anywhere in the note. */
  inNote: number;
  /** How many notes hold all of the question's words. Where many do, the words do not tell which one is meant. */
  holders: number;
  /** A short note, and not a passage of a longer one. */
  whole: boolean;
  /** How far the nearest piece (800 letters) of any note lies from the question. Missing: the search went by words. */
  nearestPiece?: number;
}

/** One limit for newer words that say that something changed, and one for a thing that is told again without saying so. */
interface Newer { changed: number; again: number }
/** `apart`: so far the two may lie from each other. `farther`: so much farther from the question than the older one. */
interface Likeness { apart: Newer; farther: Newer }
interface Limits {
  note: number; passage: number; withWords: number; near: number; piece: number; look: number; ahead: number;
  /** Not the same for both: long notes often say one thing in several places without anything having changed. */
  later: { note: Likeness; passage: Likeness };
}
const MEASURED: Array<[model: RegExp, limits: Limits]> = [
  [/^embeddinggemma/, {
    note: 0.48, passage: 0.44, withWords: 0.58, near: 0.64, piece: 0.58, look: 0.76, ahead: 0.1,
    later: {
      note: { apart: { changed: 0.48, again: 0.36 }, farther: { changed: 0.17, again: 0.02 } },
      passage: { apart: { changed: 0.48, again: 0.2 }, farther: { changed: 0.02, again: 0.02 } },
    },
  }],
];
/** By words `apart` is the part of the shorter one's words that the other one has not. */
const BY_WORDS: Likeness = { apart: { changed: 0.5, again: 0.5 }, farther: { changed: 0, again: 0 } };
/** So many notes may hold all of the question's words. */
const HOLDERS = 2;
/** By words: more than this part of them comes near, with less than this the nearest note is not worth showing. */
const SOME = 0.5, FEW = 0.25;

const limitsOf = (model?: string) => MEASURED.find(([name]) => name.test(model ?? ''))?.[1];
/** Another model finds and orders as well, but nobody measured how sure that is: only the words make it sure. */
export const isMeasured = (model: string): boolean => limitsOf(model) !== undefined;

/** `model`: the one the distances are from, when it is measured. */
export function toneOf(note: Signs, model?: string): Tone {
  const limits = limitsOf(model), tells = note.held === 1 && note.holders <= HOLDERS;
  if (!limits) return tells ? 'sure' : note.distance !== undefined || note.inNote > SOME ? 'unsure' : 'nothing';
  const distance = note.distance ?? Infinity;
  if (distance <= (note.whole ? limits.note : limits.passage) && note.ahead >= limits.ahead) return 'sure';
  if (distance <= limits.withWords && tells) return 'sure';
  if (note.inNote === 1) return 'unsure';
  const isNear = note.whole || Math.min(distance, note.nearestPiece ?? 0) <= limits.piece;
  return distance <= limits.near && isNear ? 'unsure' : 'nothing';
}

/**
 * How sure it is said. A passage of a page in a file (`told`: not told with `remember`) still goes first when it is the likeliest, and is not said to be
 * sure: on 15,962 real notes only about half of those were right, and no limit made it more than 7 in 10. By words alone nobody counted it.
 */
export const saidAs = (tone: Tone, { whole, told }: { whole: boolean; told: boolean }, model?: string): Tone =>
  (tone === 'sure' && !whole && !told && limitsOf(model) ? 'unsure' : tone);

/** Under "I found no note about that": is this nearest one near enough to be shown? */
export function worthALook(note: Signs, model?: string): boolean {
  const limits = limitsOf(model);
  return limits ? (note.distance ?? Infinity) <= limits.look : note.inNote >= FEW;
}

/** What is known of newer words beside older ones. */
export interface Later {
  /** Both are short notes, and not passages of longer ones. */
  whole: boolean;
  /** How far they lie from each other, by meaning or by words. */
  apart: number;
  /** How much farther they are from the question. Missing: only their words were compared. */
  farther?: number;
  /** They say that something changed: "from August", "instead", "ย้าย". */
  saysChanged: boolean;
  /**
   * They have every word of the question that the older ones have: what room 3 pays is no news of room 1, however alike the
   * two notes are, unless it comes about as near to the question. Missing: the older ones have none of them, as when the
   * question is in another language.
   */
  speaksOfIt?: boolean;
}

const likenessOf = (whole: boolean, model?: string): Likeness => limitsOf(model)?.later[whole ? 'note' : 'passage'] ?? BY_WORDS;
export const isAlike = (apart: number, model?: string): boolean => apart <= likenessOf(true, model).apart.changed;
/** So alike in meaning that the newer one counts even when it does not come near the question itself. */
export const isVeryAlike = (apart: number, model?: string): boolean => apart <= (limitsOf(model)?.later.note.apart.again ?? -1);

/**
 * A fact that changed: the newer note is said first, with the older one under it. When it is less certain that both are
 * about one thing, the newer one is shown under the older one.
 */
export function placeOf({ whole, apart, farther = Infinity, saysChanged, speaksOfIt }: Later, model?: string): 'first' | 'under' | null {
  const limits = likenessOf(whole, model), kind = saysChanged ? 'changed' : 'again';
  if (apart > limits.apart[kind]) return null;
  const isAboutIt = speaksOfIt !== false || farther <= limits.farther[kind];
  if (saysChanged) return isAboutIt ? 'first' : 'under';
  return speaksOfIt ? 'first' : isAboutIt ? 'under' : null;
}

const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const midnight = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();

/**
 * "today at 09:12", "yesterday", "on 12 July", "on 12 July 2025", by the clock on the wall. Exactly midnight is a day
 * without a clock.
 */
export function said(at: number, now = Date.now()): string {
  const day = new Date(at), today = new Date(now), ago = Math.round((midnight(today) - midnight(day)) / 86_400_000);
  const clock = [day.getHours(), day.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  if (ago === 0) return at === midnight(day) ? 'today' : `today at ${clock}`;
  if (ago === 1) return 'yesterday';
  const year = day.getFullYear() === today.getFullYear() ? '' : ` ${day.getFullYear()}`;
  return `on ${day.getDate()} ${MONTHS[day.getMonth()]}${year}`;
}
