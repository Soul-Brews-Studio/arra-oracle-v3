/** How sure an answer is, on both sides of each border. The numbers were measured (src/own/voice.ts): a new limit is a new measurement. */
import { describe, expect, test } from 'bun:test';
import { saidAs, toneOf, worthALook, type Signs, type Tone } from '@/own/voice.ts';

const GEMMA = 'embeddinggemma:300m', OTHER = 'bge-m3:latest';
/** A short note that is near to nothing and holds none of the question's words. */
const signs = (known: Partial<Signs>): Signs => ({ distance: 0.9, ahead: 0, held: 0, inNote: 0, holders: 0, whole: true, ...known });
const allWords = (holders: number): Partial<Signs> => ({ held: 1, inNote: 1, holders });

describe('by meaning', () => {
  const rows: Array<[what: string, known: Partial<Signs>, tone: Tone]> = [
    ['a short note that is near, and nothing else is nearly as near', { distance: 0.48, ahead: 0.1 }, 'sure'],
    ['the same, a little farther', { distance: 0.49, ahead: 0.1 }, 'unsure'],
    ['the same, with another note close behind it', { distance: 0.48, ahead: 0.09 }, 'unsure'],
    ['a passage of a long note', { distance: 0.44, ahead: 0.1, whole: false }, 'sure'],
    ['a passage as far away as a short note may be', { distance: 0.48, ahead: 0.1, whole: false }, 'unsure'],
    ['all words of the question', { distance: 0.58, ...allWords(1) }, 'sure'],
    ['all words, but it means something else', { distance: 0.59, ...allWords(1) }, 'unsure'],
    ['all words, and one more note has them', { distance: 0.58, ...allWords(2) }, 'sure'],
    ['all words, as in two more notes', { distance: 0.58, ...allWords(3) }, 'unsure'],
    ['the last that comes near', { distance: 0.64 }, 'unsure'],
    ['the first that does not', { distance: 0.65 }, 'nothing'],
    ['a passage, and some piece of a note comes near', { distance: 0.64, whole: false, nearestPiece: 0.58 }, 'unsure'],
    ['a passage, and no piece of any note does', { distance: 0.59, whole: false, nearestPiece: 0.59 }, 'nothing'],
    ['a passage that comes as near itself, one fact on a page of others', { distance: 0.58, whole: false, nearestPiece: 0.7 }, 'unsure'],
    ['a short note is its only piece', { distance: 0.6, nearestPiece: 0.6 }, 'unsure'],
    ['no piece near, and all the words stand in the note', { distance: 0.6, whole: false, nearestPiece: 0.6, inNote: 1 }, 'unsure'],
    ['however far: the words stand in the note', { distance: 0.95, held: 0.5, inNote: 1 }, 'unsure'],
  ];
  test.each(rows)('%s', (_, known, tone) => expect(toneOf(signs(known), GEMMA)).toBe(tone));

  test('a passage of a page in a file is not said to be sure', () => {
    const kinds = [{ whole: false, told: false }, { whole: true, told: false }, { whole: false, told: true }];
    expect(kinds.map((kind) => saidAs('sure', kind, GEMMA))).toEqual(['unsure', 'sure', 'sure']);
    expect([saidAs('sure', kinds[0]!), saidAs('nothing', kinds[0]!, GEMMA)]).toEqual(['sure', 'nothing']);
  });

  test('the nearest one is shown under "no note" up to a distance', () => {
    expect(worthALook(signs({ distance: 0.76 }), GEMMA)).toBe(true);
    expect(worthALook(signs({ distance: 0.77 }), GEMMA)).toBe(false);
  });
});

describe('by words alone', () => {
  const rows: Array<[what: string, known: Partial<Signs>, tone: Tone]> = [
    ['all words in one place, in at most two notes', allWords(2), 'sure'],
    ['all words, as in two more notes', allWords(3), 'unsure'],
    ['all words, but not in one place', { held: 0.5, inNote: 1 }, 'unsure'],
    ['more than half of them', { inNote: 0.6 }, 'unsure'],
    ['half of them', { inNote: 0.5 }, 'nothing'],
  ];
  test.each(rows)('%s', (_, known, tone) => expect(toneOf(signs({ distance: undefined, ...known }))).toBe(tone));

  test('the nearest one is shown under "no note" when it has a quarter of the words', () => {
    expect(worthALook(signs({ distance: undefined, inNote: 0.25 }))).toBe(true);
    expect(worthALook(signs({ distance: undefined, inNote: 0.24 }))).toBe(false);
  });
});

describe('by a model nobody measured', () => {
  test('its distances make nothing sure, and nothing unknown', () => {
    expect(toneOf(signs({ distance: 0.1, ahead: 0.5 }), OTHER)).toBe('unsure');
    expect(toneOf(signs({ distance: 0.9 }), OTHER)).toBe('unsure');
  });
  test('the words do', () => expect(toneOf(signs({ distance: 0.9, ...allWords(1) }), OTHER)).toBe('sure'));
});
