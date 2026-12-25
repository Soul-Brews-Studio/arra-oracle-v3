/** What a person reads: the words of the note first, then who said it and when. A search by words is said only where it matters. */
import { describe, expect, test } from 'bun:test';
import os from 'node:os';
import type { Answer, Found } from '@/own/ask.ts';
import { answerLines } from '@/own/ask-say.ts';

const HOME = process.env.HOME || os.homedir();
const thisYear = new Date().getFullYear(), on = (month: number, day: number, year = thisYear - 1) => new Date(year, month - 1, day).getTime();
const note = (line: string, known: Partial<Found> = {}): Found =>
  ({ id: line, source: 'a.md', file: `${HOME}/notes/a.md`, line, told: null, at: on(3, 22), ...known });
const say = (level: Answer['level'], notes: Found[], by: Answer['by'] = 'meaning') => answerLines({ level, notes, by });
const YEAR = thisYear - 1;

describe('whose the words are', () => {
  test('a file of yours, what you told me, what an agent told me', () => {
    expect(say('sure', [note('It is behind the shed.')])).toEqual(['It is behind the shed.', `   ~/notes/a.md, 22 March ${YEAR}`]);
    expect(say('sure', [note('It is behind the shed.', { told: 'you' })])[1]).toBe(`   you told me on 22 March ${YEAR}`);
    expect(say('sure', [note('It is behind the shed.', { told: 'agent', at: on(7, 12) })])[1]).toBe(`   an agent told me on 12 July ${YEAR}`);
  });
});

describe('two notes about one thing', () => {
  const older = note('It costs 900.', { at: on(3, 3) }), newer = note('It costs 1,100 now.', { at: on(7, 12) });
  test('the older one stands under the newer one, and is not said to be over', () => {
    expect(say('sure', [{ ...newer, before: older }])[2]).toBe(`Before that, on 3 March ${YEAR}: It costs 900.`);
  });
  test('a newer one that may be about something else is said to be only that', () => {
    expect(say('sure', [{ ...older, newer }])[2]).toBe(`Newer, and much like it (12 July ${YEAR}): It costs 1,100 now.`);
  });
});

describe('how sure', () => {
  test('others that are as sure follow', () => {
    const file = `   ~/notes/a.md, 22 March ${YEAR}`;
    expect(say('sure', [note('One.'), note('Two.')])).toEqual(['One.', file, 'Also:', '   Two.', `   ${file}`]);
  });
  test('what comes near is said to come near', () => expect(say('unsure', [note('One.')])[0]).toBe('I am not sure. This comes nearest:'));
  test('no note, and the nearest one', () => {
    expect(say('nothing', [note('One.')])).toEqual(['I found no note about that. The nearest I have:', '   One.', `      ~/notes/a.md, 22 March ${YEAR}`]);
  });
  test('no note at all, and how to tell me', () => expect(say('nothing', [])).toEqual(['I found no note about that.', '   To tell me: arra remember "..."']));
  test('nothing was read or told yet: how to begin', () => expect(say('nothing', [], 'empty')[0]).toBe('I know nothing yet.'));
});

describe('what the search went by', () => {
  const said = (level: Answer['level'], by: Answer['by']) => say(level, level === 'nothing' ? [] : [note('One.')], by).join('\n');
  test('by words: said where it found nothing', () => {
    expect(said('nothing', 'words')).toContain('I search by words only');
    expect(said('sure', 'words')).not.toContain('words only');
  });
  test('an embedder that is away: said where nothing is sure', () => {
    for (const level of ['nothing', 'unsure'] as const) expect(said(level, 'away')).toContain('does not answer now');
    expect(said('sure', 'away')).not.toContain('does not answer now');
  });
});
