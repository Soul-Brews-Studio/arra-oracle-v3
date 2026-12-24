/**
 * The page of `arra friend`: it fits a screen, the lives that are kept back have a line of their own and are never quoted, and a life that failed is named,
 * not counted.
 */
import { describe, expect, test } from 'bun:test';
import type { Asked, Round } from '@/own/friend/asking.ts';
import { LIFE_NAMES, LIVES, questionsOf, questionsOfTold, type Life, type Question } from '@/own/friend/lives.ts';
import { report, type Results } from '@/own/friend/report.ts';

/** Every third question goes wrong, and sounds sure. */
const asked = (life: Life) => (question: Question, n: number): Asked =>
  ({ life, question, level: 'sure', by: 'words', shown: [n % 3 ? question.answer ?? 'x' : 'x'], beside: [], line: question.says ?? 'A line of a note.' });
const roundOf = (life: Life): Round => {
  const told = questionsOfTold(life).map(asked(life));
  return { life, atOnce: told, dayAfter: questionsOf(life).map(asked(life)), afterAgain: told };
};
const results: Results = {
  rounds: LIFE_NAMES.map(roundOf), how: 'I search by words only.', times: { prompt: [20, 10, 900], command: [170, 160, 180] },
  notes: { asked: 50, lost: ['~/notes/lost.md'], times: [12] }, own: null,
};
const kept = LIFE_NAMES.filter((life) => LIVES[life].kept), open = LIFE_NAMES.filter((life) => !LIVES[life].kept);
/** The questions of these lives that stand on the page. */
const quoted = (lines: string[], lives: Life[]) => lives.flatMap(questionsOf).filter(({ q }) => lines.some((line) => line.includes(`"${q}"`)));

describe('the page of arra friend', () => {
  test('fits a screen, with the one sentence on top', () => {
    const page = report(results);
    expect(page[0]).toMatch(/^Of 100 things you ask me, about \d+ are answered right\.$/);
    expect(page[1]).toMatch(/^When I sound sure, I am wrong about \d+ times in 100\.$/);
    expect(page.length).toBeLessThanOrEqual(30);
    expect(page.filter((line) => line.length > 100)).toEqual([]);
  });

  test('a share is rounded against the arra: 2 of 3 right are 66 of 100, 1 of 3 wrong are 34', () => {
    const life = 'family', three = questionsOf(life).filter(({ answer }) => answer).slice(0, 3).map(asked(life));
    expect(report({ rounds: [{ life, atOnce: [], dayAfter: three, afterAgain: [] }], how: '' }).slice(0, 2)).toEqual([
      'Of 100 things you ask me, about 66 are answered right.', 'When I sound sure, I am wrong about 34 times in 100.',
    ]);
  });

  test('the lives that are kept back have a line of their own, counted from them alone', () => {
    const right = kept.flatMap((life) => questionsOf(life).filter(({ answer }, n) => answer && n % 3)).length;
    const line = report(results).find((one) => one.includes('lives kept back'))!;
    expect(line).toMatch(new RegExp(` ${right} of ${kept.flatMap(questionsOf).length} right, `));
  });

  test('their questions are never printed, also not by --all; by --kept they are', () => {
    expect(quoted(report(results), kept)).toEqual([]);
    expect(quoted(report(results, { all: true }), kept)).toEqual([]);
    expect(quoted(report(results, { kept: true }), kept).length).toBeGreaterThan(30);
  });

  test('--all prints every miss of the others, with what would have been right', () => {
    const page = report(results, { all: true });
    const misses = open.flatMap((life) => questionsOf(life).filter(({ answer }, n) => n % 3 === 0 || !answer));
    expect(quoted(page, open).length).toBe(misses.length);
    expect(page.filter((line) => line.startsWith('      Right is: ')).length).toBe(misses.length);
  });

  test('a life that could not be measured is named with the reason, and not counted as wrong', () => {
    const page = report({ rounds: [roundOf('family')], how: '', failed: [{ life: 'landlady', why: 'it was stopped after 180 s' }] });
    expect(page).toContain('Not measured: landlady (it was stopped after 180 s).');
    expect(page.some((line) => line.startsWith('Measured now on 1 made-up life: '))).toBe(true);
    const none = report({ rounds: [], how: '', failed: [{ life: 'family', why: 'no room' }] });
    expect(none).toEqual(['I could not measure anything.', 'Not measured: family (no room).']);
  });

  test('says when the embedder was not there for some of it', () => {
    const [first, ...others] = roundOf('family').dayAfter, away = { ...first!, by: 'away' as const };
    const page = report({ rounds: [{ life: 'family', atOnce: [], dayAfter: [away, ...others], afterAgain: [] }], how: '' });
    expect(page).toContain('The embedder did not answer 1 time: there I searched by words only.');
  });
});
