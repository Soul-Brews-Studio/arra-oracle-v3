/**
 * The page of `arra friend`: it fits a small window, the lives that are kept back have lines of their own and are never quoted, and what could not be measured
 * is named with the reason, and not counted.
 */
import { describe, expect, test } from 'bun:test';
import type { Asked, Round } from '@/own/friend/asking.ts';
import { LIFE_NAMES, LIVES, questionsOf, questionsOfTold, type Life, type Mark, type Question } from '@/own/friend/lives.ts';
import { report, type Results } from '@/own/friend/report.ts';

/** Every third question goes wrong, and the answer sounds sure. */
const isWrong = (_: Question, n: number) => n % 3 === 0;
const asked = (life: Life) => (question: Question, n: number): Asked => {
  const wrong = isWrong(question, n), line = wrong ? 'A line of another note, and longer than what has room beside a question.' : question.says ?? '';
  return { life, question, level: question.answer || wrong ? 'sure' : 'nothing', by: 'words', shown: [wrong ? 'x' : question.answer ?? 'x'], beside: [], line };
};
const roundOf = (life: Life): Round => {
  const told = questionsOfTold(life).map(asked(life));
  return { life, atOnce: told, dayAfter: questionsOf(life).map(asked(life)), afterAgain: told };
};
const results: Results = {
  rounds: LIFE_NAMES.map(roundOf), how: 'I search by words only.', times: { prompt: [20, 10, 900], command: [170, 160, 180] },
  notes: { asked: 50, lost: [], times: [12] }, own: null,
};
const livesThatAre = (...marks: Mark[]) => LIFE_NAMES.filter((life) => marks.includes(LIVES[life]));
const kept = livesThatAre('kept', 'unseen'), open = livesThatAre('open');
/** The questions of these lives that stand on the page, whole or cut. */
const quoted = (lines: string[], lives: Life[]) => {
  const [short, whole] = [/"(.*?) \.\.\."/, /"(.*?)"/].map((form) => lines.flatMap((line) => form.exec(line)?.[1] ?? []));
  return lives.flatMap(questionsOf).filter(({ q }) => whole!.includes(q) || short!.some((start) => q.startsWith(start)));
};

describe('the page of arra friend', () => {
  test('has the one sentence on top, and no line that breaks in a window of 80 letters', () => {
    const page = report(results);
    expect(page[0]).toMatch(/^Of 100 things you ask me, about \d+ are answered right \(\d+ of \d+\)\.$/);
    expect(page[1]).toMatch(/^When I sound sure, I am wrong about \d+ times in 100 \(\d+ of \d+\)\.$/);
    expect(page.filter((line) => line.length > 80)).toEqual([]);
  });

  test('leaves the last of 24 lines for what is typed next, also with advice that takes two lines, or with own questions that went wrong', () => {
    const how = 'I search by words only: ask with words that stand in the note. (With an embedder I would understand other words and other languages too.)';
    const missed = ['one', 'two', 'three'].map((q) => ({ q, note: null, said: 'I was sure: A line.' })), day = { day: '2026-12-25', right: [], wrong: [] };
    const own = { today: { ...day, wrong: ['one', 'two', 'three'] }, before: day, unsure: 0, missed, gone: [], unread: [] };
    const high = (page: string[]) => page.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 80)), 0);
    expect([report(results), report({ ...results, how }), report({ ...results, how, own })].map(high).filter((lines) => lines > 23)).toEqual([]);
  });

  test('a share is rounded against the arra: 2 of 3 right are 66 of 100, 1 of 3 wrong are 34', () => {
    const life = 'family', three = questionsOf(life).filter(({ answer }) => answer).slice(0, 3).map(asked(life));
    expect(report({ rounds: [{ life, atOnce: [], dayAfter: three, afterAgain: [] }], how: '' }).slice(0, 2)).toEqual([
      'Of 100 things you ask me, about 66 are answered right (2 of 3).', 'When I sound sure, I am wrong about 34 times in 100 (1 of 3).',
    ]);
  });

  test('the lives that are kept back have a line of their own, those that no rule was made with too, each counted from them alone', () => {
    for (const [mark, name] of [['kept', 'lives kept back'], ['unseen', 'lives my rules never saw']] as const) {
      const lives = livesThatAre(mark), all = lives.flatMap(questionsOf).length, wrong = lives.flatMap((life) => questionsOf(life).filter(isWrong)).length;
      expect(report(results).find((line) => line.includes(name))).toContain(` ${all - wrong} of ${all} right, ${wrong} of `);
    }
  });

  test('their questions are never printed, also not by --all; by --kept they are', () => {
    expect(quoted(report(results), kept)).toEqual([]);
    expect(quoted(report(results, { all: true }), kept)).toEqual([]);
    expect(quoted(report(results, { kept: true }), kept).length).toBeGreaterThan(30);
  });

  test('--all prints every miss of the others, with what would have been right', () => {
    const page = report(results, { all: true });
    const misses = open.flatMap((life) => questionsOf(life).filter(isWrong));
    expect(quoted(page, open).length).toBe(misses.length);
    expect(page.filter((line) => line.startsWith('      Right is: ')).length).toBe(misses.length);
  });

  test('a life that could not be measured is named with the reason, and not counted as wrong', () => {
    const page = report({ rounds: [roundOf('family')], how: '', failed: [{ life: 'landlady', why: 'it was stopped after 180 s' }] });
    expect(page).toContain('Not measured: landlady (it was stopped after 180 s).');
    expect(page.some((line) => line.startsWith('Measured now on 1 made-up life: '))).toBe(true);
    const none = report({ rounds: [], how: '', failed: [{ life: 'family', why: 'no room' }, { life: 'coach', why: 'no room' }] });
    expect(none).toEqual(['I could not measure anything.', 'Not measured: family, coach (no room).']);
  });

  test('when only "arra again" failed for one life, no number is said for after it, and nobody is warned that I forget', () => {
    const half: Round = { ...roundOf('family'), afterAgain: undefined };
    const page = report({ rounds: [half, roundOf('landlady')], how: '', failed: [{ life: 'family', why: 'no room', again: true }] });
    expect(page).toContain('Not measured: family after "arra again" (no room).');
    expect(page.find((line) => line.includes('told, then closed'))).toMatch(/ at once, \d+ reopened$/);
    expect(page.filter((line) => line.startsWith('Careful'))).toEqual([]);
  });

  test('a note of the person that is not found by its own words is named', () => {
    const page = report({ ...results, notes: { asked: 50, lost: ['notes/lost.md'], times: [12] } }).join('\n');
    expect(page).toContain('   your own notes           49 of 50 found by their own words, 0.02 s each\n      not found: notes/lost.md\n');
  });

  test('says when the embedder was not there for some of it', () => {
    const [first, ...others] = roundOf('family').dayAfter, away = { ...first!, by: 'away' as const };
    const page = report({ rounds: [{ life: 'family', atOnce: [], dayAfter: [away, ...others], afterAgain: [] }], how: '' });
    expect(page).toContain('The embedder did not answer 1 time: there I searched by words only.');
  });
});
