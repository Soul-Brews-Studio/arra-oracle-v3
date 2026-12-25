/** The strict count, on a list made by hand: what a person sees first is what counts, and nothing is right because the right note stood somewhere. */
import { describe, expect, test } from 'bun:test';
import { STRANGER, type Asked, type Round } from '@/own/friend/asking.ts';
import { isRight, onTheScreen, sureAndWrong, verdictOf, type Verdict } from '@/own/friend/count.ts';
import type { Question } from '@/own/friend/lives.ts';
import { tallyOf } from '@/own/friend/tally.ts';

const told: Question = { id: 'Q1', kind: 'changed', q: 'when do we open', answer: 'new', says: 'open at 8', old: 'old' };
const never: Question = { id: 'Q2', kind: 'none', q: 'who made the door', answer: null, near: 'new' };
const asked = (question: Question, level: Asked['level'], shown: string[], line = 'We open  at 8 now.', beside: string[] = []): Asked =>
  ({ life: 'family', question, level, by: 'words', shown, beside, line });

const LIST: Array<[what: string, one: Asked, verdict: Verdict]> = [
  ['the right note first, sure', asked(told, 'sure', ['new']), 'right'],
  ['the right note first, after "I am not sure"', asked(told, 'unsure', ['new', 'x']), 'right'],
  ['the right words, set otherwise than in the file', asked(told, 'sure', ['new'], '**We Open** at\n8'), 'right'],
  ['the right note, and lines of it that do not answer', asked(told, 'sure', ['new'], 'The door is green.'), 'other words'],
  ['what held before, said as if it held now', asked(told, 'sure', ['old', 'new'], 'We open at 9.'), 'the old one'],
  ['what held before, with the newer note under it', asked(told, 'sure', ['old'], 'We open at 9.', ['new']), 'the old one'],
  ['another note first, the right one second', asked(told, 'unsure', ['x', 'new'], 'We close at 5.'), 'another note'],
  ['"I found no note", with the right one as the nearest', asked(told, 'nothing', ['new']), 'no note'],
  ['"I found no note" about what nobody told', asked(never, 'nothing', ['new']), 'right'],
  ['"I am not sure" about what nobody told', asked(never, 'unsure', ['new']), 'never told'],
  ['sure about what nobody told', asked(never, 'sure', ['new']), 'never told'],
  ['a note that is nobody\'s here', asked(told, 'sure', [STRANGER], 'We open at 8.'), 'a stranger'],
];

describe('the strict count', () => {
  for (const [what, one, verdict] of LIST) test(`${what}: ${verdict}`, () => { expect(verdictOf(one)).toBe(verdict); });

  test('sure and wrong is what was said as sure and is not right, also when nobody told it', () => {
    expect(LIST.filter(([, one]) => sureAndWrong(one)).map(([what]) => what)).toEqual([
      'the right note, and lines of it that do not answer', 'what held before, said as if it held now', 'what held before, with the newer note under it',
      'sure about what nobody told', 'a note that is nobody\'s here',
    ]);
  });

  test('"on the screen" is the wider one: first, below it, or as the nearest', () => {
    expect(LIST.filter(([, one]) => !isRight(one) && onTheScreen(one)).map(([what]) => what)).toEqual([
      'the right note, and lines of it that do not answer', 'what held before, said as if it held now', 'what held before, with the newer note under it',
      'another note first, the right one second', '"I found no note", with the right one as the nearest',
    ]);
  });

  test('each number of the page is counted from the same list', () => {
    const list = LIST.map(([, one], n) => ({ ...one, question: { ...one.question, id: `Q${n}` } }));
    const rounds: Round[] = [{ life: 'family', atOnce: list.slice(0, 4), dayAfter: list, afterAgain: list.slice(2, 4) }], tally = tallyOf(rounds);
    expect(tally.right).toEqual([4, 12]);
    expect(tally.sureAndWrong).toEqual([5, 7]);
    expect(tally.told).toEqual([3, 9]);
    expect(tally.toldUnsure).toBe(1);
    expect(tally.kinds.changed).toEqual([3, 9]);
    expect(tally.wrongLines).toBe(1);
    expect(tally.never).toEqual({ nothing: 1, unsure: 1, sure: 1 });
    expect(tally.onTheScreen).toEqual([8, 9]);
    expect([tally.atOnce, tally.dayAfter, tally.afterAgain]).toEqual([[3, 4], [3, 4], [1, 2]]);
    expect(tally.strangers).toBe(1);
    expect([tally.kept, tally.unseen]).toEqual([[0, 0], [0, 0]]);
    expect(tallyOf([...rounds, { life: 'coach', atOnce: [], dayAfter: [] }]).afterAgain).toBeNull(); // of one life nobody knows: then of all
  });
});
