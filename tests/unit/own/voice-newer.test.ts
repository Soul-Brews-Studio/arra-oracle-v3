/** Of two notes about one thing the newer one is said first; when it is less certain that they are about one thing, it stands under the older one. */
import { describe, expect, test } from 'bun:test';
import { isVeryAlike, placeOf, type Later } from '@/own/voice.ts';

const GEMMA = 'embeddinggemma:300m';
type Row = [what: string, later: Omit<Later, 'whole'>, place: ReturnType<typeof placeOf>];

const either: Row[] = [
  ['alike, says that something changed, and speaks of what was asked', { apart: 0.48, farther: 0.3, saysChanged: true, speaksOfIt: true }, 'first'],
  ['a little less alike', { apart: 0.49, farther: 0.3, saysChanged: true, speaksOfIt: true }, null],
  ['the question is in another language: no word can tell', { apart: 0.48, farther: 0.3, saysChanged: true }, 'first'],
  ['told again, and no word can tell whether it is the same thing', { apart: 0.2, farther: 0.3, saysChanged: false }, 'under'],
  ['told again without a word of the question, and just as near to it', { apart: 0.1, farther: 0.02, saysChanged: false, speaksOfIt: false }, 'under'],
  ['told again about another room', { apart: 0.1, farther: 0.03, saysChanged: false, speaksOfIt: false }, null],
];
describe.each([['two short notes', true], ['passages of longer ones', false]] as const)('%s', (_, whole) => {
  test.each(either)('%s', (_, later, place) => expect(placeOf({ ...later, whole }, GEMMA)).toBe(place));
});

const notes: Row[] = [
  ['it lacks a word of the question, and comes about as near to it', { apart: 0.48, farther: 0.17, saysChanged: true, speaksOfIt: false }, 'first'],
  ['it lacks a word and is farther: what room 3 pays is no news of room 1', { apart: 0.1, farther: 0.18, saysChanged: true, speaksOfIt: false }, 'under'],
  ['told again with another value, without a word of change', { apart: 0.36, farther: 0.3, saysChanged: false, speaksOfIt: true }, 'first'],
  ['the same, less alike', { apart: 0.37, farther: 0.3, saysChanged: false, speaksOfIt: true }, null],
];
test.each(notes)('two short notes: %s', (_, later, place) => expect(placeOf({ ...later, whole: true }, GEMMA)).toBe(place));

const passages: Row[] = [
  ['it lacks a word of the question, and comes just as near to it', { apart: 0.48, farther: 0.02, saysChanged: true, speaksOfIt: false }, 'first'],
  ['it lacks a word and is a little farther: long notes come back to things', { apart: 0.1, farther: 0.03, saysChanged: true, speaksOfIt: false }, 'under'],
  ['told again, nearly in the same words', { apart: 0.2, farther: 0.3, saysChanged: false, speaksOfIt: true }, 'first'],
  ['told again in other words', { apart: 0.21, farther: 0.3, saysChanged: false, speaksOfIt: true }, null],
];
test.each(passages)('passages of longer ones: %s', (_, later, place) => expect(placeOf({ ...later, whole: false }, GEMMA)).toBe(place));

test('newer words that do not come near the question count when they are very much like the older ones', () => {
  expect(isVeryAlike(0.36, GEMMA)).toBe(true);
  expect(isVeryAlike(0.37, GEMMA)).toBe(false);
  expect(isVeryAlike(0)).toBe(false); // by words alone they have to come near
});

test('by words alone half of them have to be the same', () => {
  expect(placeOf({ whole: true, apart: 0.5, saysChanged: false, speaksOfIt: true })).toBe('first');
  expect(placeOf({ whole: true, apart: 0.51, saysChanged: true, speaksOfIt: true })).toBeNull();
});

test('by words alone nothing that lacks one of them comes as near', () => {
  expect(placeOf({ whole: true, apart: 0.1, saysChanged: true, speaksOfIt: false })).toBe('under');
  expect(placeOf({ whole: true, apart: 0.1, saysChanged: false, speaksOfIt: false })).toBeNull();
});
