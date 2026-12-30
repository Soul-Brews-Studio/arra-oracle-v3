/**
 * A fact that changed, or was told again with another value: two notes say something of one thing, and the newer one counts.
 * How alike they have to be is in voice.ts.
 */
import { farFrom } from './how-near.ts';
import { today } from './put-aside.ts';
import { saysChanged, wordStems } from './small-words.ts';
import { isAlike, isVeryAlike, placeOf } from './voice.ts';
import type { Beside, Weighed } from './weigh.ts';

/** What was written of one thing at different times. `first` is said first, and one of the others stands under it. */
interface OfOneThing { first: Weighed; before?: Weighed; newer?: Weighed }

/** `one`: what comes nearest to the question. `all`: every passage of every note; `notes`: the best one of each. */
export function ofOneThing(one: Weighed, all: Weighed[], notes: Weighed[], question: string, model?: string): OfOneThing {
  const later = newerThan(one, all, question, model);
  if (later?.place === 'first') return { first: later.words, before: one };
  if (later) return { first: one, newer: later.words };
  const isOver = (other: Weighed) => other.tone === one.tone && newerThan(other, [one], question, model)?.place === 'first';
  return { first: one, before: notes.filter(isOver).sort((a, b) => b.at - a.at)[0] };
}

/** By meaning, else the part of the shorter one's words that the other has not. One word in common is no likeness. */
function apart(one: Beside, other: Beside, model?: string): number {
  if (model && one.meaning && other.meaning) return farFrom(one.meaning, other.meaning);
  const both = [...one.words].filter((word) => other.words.has(word)).length;
  return both > 1 ? 1 - both / Math.min(one.words.size, other.words.size) : 1;
}

/** Has the newer one every word of the question that the older one has? Unknown when the older one has none of them. */
function speaksOfIt(newer: Beside, older: Beside, question: string): boolean | undefined {
  const asked = [...wordStems(question)].filter((word) => older.words.has(word));
  return asked.length ? asked.every((word) => newer.words.has(word)) : undefined;
}

/**
 * What was told has the minute of its telling. Of a file only the day counts: a folder that was copied was written within one
 * second, and which of its files came first says nothing.
 */
const isLater = (one: Beside, other: Beside): boolean =>
  one.at > other.at && (one.told !== null || today(new Date(one.at)) !== today(new Date(other.at)));

interface Newer { words: Weighed; place: 'first' | 'under' }

/** The newest that was written after this about the same thing. It has to come near the question as well, or be very much like this. */
function newerThan(one: Weighed, all: Weighed[], question: string, model?: string): Newer | undefined {
  const found = all.filter((other) => isLater(other, one)).flatMap((words) => {
    const between = apart(one, words, model);
    if (words.tone === 'nothing' && !isVeryAlike(between, model)) return [];
    const farther = words.distance !== undefined && one.distance !== undefined ? words.distance - one.distance : undefined;
    const known = { whole: words.whole && one.whole, apart: between, farther, saysChanged: saysChanged(words.text) };
    const place = placeOf({ ...known, speaksOfIt: speaksOfIt(words, one, question) }, model);
    return place ? [{ words, place, between }] : [];
  });
  const isFirst = ({ place }: Newer) => Number(place === 'first');
  return found.sort((a, b) => isFirst(b) - isFirst(a) || b.words.at - a.words.at || a.between - b.between)[0];
}

/** Are these two one fact, before and after it changed? */
export function isSameFact(one: Beside, other: Beside, model?: string): boolean {
  const newer = [one, other].find((it) => isLater(it, it === one ? other : one));
  return newer !== undefined && saysChanged(newer.text) && isAlike(apart(one, other, model), model);
}
