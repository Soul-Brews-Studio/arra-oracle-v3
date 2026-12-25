/**
 * Six arras that are no use to anybody, each in its own way, and one that is as good as can be. The measure has to show the difference: a page that looks
 * well for a mute or a parrot would say nothing of a real one either.
 */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import type { Answer, Found } from '@/own/ask.ts';
import { askAll, type Round } from '@/own/friend/asking.ts';
import { LIFE_NAMES, notesOf, questionsOf, questionsOfTold, splitNotes, type Life, type Question } from '@/own/friend/lives.ts';
import { report } from '@/own/friend/report.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

type Moment = 'at once' | 'day after' | 'after again';
type Planted = (question: Question, life: Life, moment: Moment) => Answer;

const place = tempDir('friend-planted-');
for (const life of LIFE_NAMES) {
  fs.mkdirSync(path.join(place, life));
  for (const { id, text } of notesOf(life)) fs.writeFileSync(path.join(place, life, `${id}.md`), `${text}\n`);
}
const found = (life: Life, id: string): Found => {
  const line = notesOf(life).find((note) => note.id === id)!.text;
  return { id, source: id, file: path.join(place, life, `${id}.md`), day: '2026-12-25', line, told: null, at: 0 };
};
const saying = (level: Answer['level'], ...notes: Found[]): Answer => ({ level, notes, by: 'words' });

const good: Planted = ({ answer }, life) => (answer ? saying('sure', found(life, answer)) : saying('nothing'));
const mute: Planted = () => saying('nothing');
/** The best search there could be, and never a word that it does not know. */
const parrot: Planted = ({ answer, near }, life) => saying('sure', found(life, answer ?? near ?? notesOf(life)[0]!.id));
/** Knows when it was told nothing, and says the wrong thing, sure, for everything else. */
const liar: Planted = ({ answer }, life) => (answer ? saying('sure', found(life, notesOf(life).find(({ id }) => id !== answer)!.id)) : saying('nothing'));
const forgetful = (from: Moment[]): Planted => (question, life, moment) => {
  const wasTold = splitNotes(life).told.some((note) => note.id === question.answer);
  return wasTold && from.includes(moment) ? saying('nothing') : good(question, life, moment);
};
/** One in ten answers is from the life of somebody else. */
const mixedUp: Planted = (question, life, moment) => {
  const other = life === 'family' ? 'landlady' : 'family', n = questionsOf(life).findIndex(({ id }) => id === question.id);
  return question.answer && n % 10 === 0 ? saying('sure', found(other, notesOf(other)[0]!.id)) : good(question, life, moment);
};

async function pageOf(planted: Planted): Promise<{ page: string; careful: string[] }> {
  const rounds: Round[] = [];
  for (const life of LIFE_NAMES) {
    const byWords = new Map(questionsOf(life).map((question) => [question.q, question]));
    const at = (moment: Moment, questions: Question[]) => askAll(life, questions, async (q) => planted(byWords.get(q)!, life, moment));
    const atOnce = await at('at once', questionsOfTold(life)), dayAfter = await at('day after', questionsOf(life));
    rounds.push({ life, atOnce, dayAfter, afterAgain: await at('after again', questionsOfTold(life)) });
  }
  const lines = report({ rounds, how: 'By words.' });
  expect(lines.filter((line) => line.length > 80)).toEqual([]);
  return { page: lines.join('\n'), careful: lines.filter((line) => line.startsWith('Careful')) };
}
const all = LIFE_NAMES.flatMap(questionsOf), neverTold = all.filter(({ answer }) => answer === null).length;

describe('the measure', () => {
  test('has nothing to say against an arra that is always right', async () => {
    const { page, careful } = await pageOf(good);
    expect(page).toMatch(/^Of 100 things you ask me, about 100 are answered right .*\nWhen I sound sure, I am wrong about 0 times in 100 /);
    expect(careful).toEqual([]);
    expect(page).not.toContain('What went wrong');
  });

  test('shows a mute as bad: never wrong, and of no use', async () => {
    const { page, careful } = await pageOf(mute);
    expect(page).toContain(`are answered right (${neverTold} of ${all.length}).\nI never sound sure.\n`);
    expect(careful).toEqual(['Careful: I found nothing of what I was told.']);
  });

  test('shows a parrot as bad, however well it searches', async () => {
    const { page, careful } = await pageOf(parrot);
    expect(page).toContain(` times in 100 (${neverTold} of ${all.length}).\n`);
    expect(careful).toEqual(['Careful: I answer even what nobody ever told me. Do not trust me.']);
  });

  test('shows a liar as bad: every time it sounds sure it is wrong', async () => {
    const { page, careful } = await pageOf(liar);
    expect(page).toContain('When I sound sure, I am wrong about 100 times in 100 ');
    expect(careful).toEqual(['Careful: I found nothing of what I was told.']);
  });

  test('shows one that forgets when it is closed', async () => {
    const { page, careful } = await pageOf(forgetful(['day after', 'after again']));
    expect(careful).toHaveLength(2);
    expect(careful[0]).toMatch(/^Careful: I forget\. Right at once: (\d+) of \1, after closing and opening: 0\.$/);
    expect(page).toMatch(/told, then closed +(\d+) of \1 at once, 0 reopened, 0 after "arra again"/);
  });

  test('shows one that loses it only when it reads everything again', async () => {
    const { careful } = await pageOf(forgetful(['after again']));
    expect(careful).toEqual([expect.stringMatching(/^Careful: I forget\. .*, after "arra again": 0\.$/)]);
  });

  test('shows one that mixes up two lives', async () => {
    const { careful } = await pageOf(mixedUp);
    expect(careful).toEqual([expect.stringMatching(/^Careful: I mix people up\. \d+ answers came from the notes of somebody else\.$/)]);
  });
});
