/**
 * `arra friend` on a machine without an embedder, to its end: every life is told, closed, opened and asked, the numbers of the page are those of the answers,
 * and everything that went wrong stands there by name. No number of today is written here: they move with every rule of the answer (src/own/ask.ts). What a
 * worse search would break is held against the simplest search there is. The person's own questions are asked with it.
 */
import { beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { LIFE_NAMES, notesOf, questionsOf, questionsOfTold, type Life } from '@/own/friend/lives.ts';
import { type Said, ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('friend-by-words'), file = path.join(here.root, '.arra', 'friend.jsonl');
const QUESTIONS = [
  '{"q": "where is the spare key", "note": "~/notes/2026-03-05.md"}',
  '{"q": "who sells the bread", "note": "~/notes/2026-03-05.md"}',
  'this is no line of mine',
  '{"q": "passport number", "note": null}',
  '{"q": "what was on the old page", "note": "~/notes/gone.md"}',
  '{"day": "2026-12-18", "right": ["who sells the bread"], "wrong": ["passport number"]}',
];
let said: Said;

beforeAll(async () => {
  here.put('notes/2026-03-05.md', 'The spare key hangs behind the blue cupboard.\n');
  here.put('notes/2026-03-06.md', 'We buy bread at Tanin market on Saturday mornings, Mali sells it.\n');
  await here.arra(['notes']);
  fs.writeFileSync(file, QUESTIONS.join('\n'), { mode: 0o644 });
  const program = [process.execPath, path.resolve(import.meta.dir, '../../_support/friend-words.ts'), '--all', '--kept'];
  const env = here.environment({ ORACLE_DATA_DIR: path.join(here.root, '.arra'), ORACLE_REPO_ROOT: here.root });
  const run = Bun.spawn(program, { cwd: here.root, env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
  said = { code, out, err };
}, 60_000); // a few seconds on the machine it was written on

type Share = [some: number, all: number];
const sum = (shares: Share[]): Share => [shares.reduce((n, [some]) => n + some, 0), shares.reduce((n, [, all]) => n + all, 0)];
/** The two numbers that stand on the page after these words. */
function share(words: string): Share {
  const [, some, all] = new RegExp(`^ *${words}[ (]+(\\d+) of (\\d+)`, 'm').exec(said.out) ?? [];
  return [Number(some), Number(all)];
}
/** What the page says of one life: its numbers, and the questions that went wrong. */
function lifeOf(life: Life): { right: Share; sureAndWrong: Share; missed: string[]; wereSure: number } {
  const [title, ...lines] = said.out.split('\n\n').find((part) => part.startsWith(`${life}: `))!.trimEnd().split('\n');
  const [right, all, wrong, sure] = [...title!.matchAll(/\d+/g)].map(Number) as [number, number, number, number];
  const missed = lines.flatMap((line) => /^ {3}"(.*)"$/.exec(line)?.[1] ?? []);
  return { right: [right, all], sureAndWrong: [wrong, sure], missed, wereSure: lines.filter((line) => line.startsWith('      I was sure: ')).length };
}
/** The note that has the most words of the question, the newest of equals. */
function byCounting(life: Life, question: string): string {
  const parts = new Intl.Segmenter('th', { granularity: 'word' });
  const words = (text: string) => new Set([...parts.segment(text.toLowerCase())].filter((part) => part.isWordLike).map(({ segment }) => segment));
  const asked = words(question), notes = notesOf(life).map(({ id, text }) => ({ id, shared: words(text).intersection(asked).size }));
  return notes.reduce((best, note) => (note.shared >= best.shared ? note : best)).id;
}

describe('arra friend, by words only', () => {
  test('tells, closes, opens and asks every life, and says how it searches', () => {
    expect(said.code).toBe(0);
    const [notes, questions, told] = [notesOf, questionsOf, questionsOfTold].map((all) => LIFE_NAMES.flatMap((life): unknown[] => all(life)).length);
    expect(said.out).toContain(`Measured now on ${LIFE_NAMES.length} made-up lives: ${notes} notes told, ${questions} questions asked.\n`);
    expect(said.out).toContain('\nI search by words only');
    expect(said.out).toMatch(new RegExp(`^ +told, then closed +\\d+ of ${told} at once, \\d+ reopened, \\d+ after "arra again"$`, 'm'));
    expect(said.out).not.toMatch(/Not measured|Careful/);
  });

  test('has a line for each thing a person needs to know', () => {
    const names = [
      'what I was told', 'after "I am not sure"', 'in the same words', 'in other words', 'in the other language', 'changed since', 'from a long note',
      'what nobody told me', 'on the screen', 'told, then closed', 'lives kept back', 'lives my rules never saw', 'a question takes', 'your own notes',
    ];
    expect(names.filter((name) => !new RegExp(`^ +${name} +\\d`, 'm').test(said.out))).toEqual([]);
  });

  test('the numbers add up: those of the lives, those of the kinds, and the one sentence on top', () => {
    const lives = LIFE_NAMES.map(lifeOf), told = share('what I was told'), never = share('what nobody told me');
    expect(share('Of 100 things you ask me, about \\d+ are answered right')).toEqual(sum(lives.map(({ right }) => right)));
    expect(share('When I sound sure, I am wrong about \\d+ times in 100')).toEqual(sum(lives.map(({ sureAndWrong }) => sureAndWrong)));
    expect(sum(['in the same words', 'in other words', 'in the other language', 'changed since'].map(share))).toEqual(told);
    expect(sum([told, never])).toEqual(sum(lives.map(({ right }) => right)));
  });

  test('every miss stands there by its question, and what I was sure of and got wrong as that', () => {
    for (const life of LIFE_NAMES) {
      const { right: [right, all], sureAndWrong: [wrong], missed, wereSure } = lifeOf(life);
      expect([life, missed.length, wereSure]).toEqual([life, all - right, wrong]);
      expect(missed.filter((q) => !questionsOf(life).some((question) => question.q === q))).toEqual([]);
    }
  });

  test('stands above the floor: a search that takes the last hit for the first one does not, nor an arra that is sure of nearly everything', () => {
    const plain = LIFE_NAMES.flatMap((life) => questionsOf(life).filter(({ kind }) => kind === 'plain').map((question) => ({ life, ...question })));
    const counted = plain.filter(({ life, q, answer }) => byCounting(life, q) === answer).length, [right, asked] = share('in the same words');
    expect(asked).toBe(plain.length);
    expect(right / counted).toBeGreaterThan(0.85); // I may say that I have no note where counting would guess, and that is all. The last hit first: 0.8
    const [wrong, sure] = share('When I sound sure, I am wrong about \\d+ times in 100');
    expect(wrong / sure).toBeLessThan(0.5); // more often right than wrong, or "sure" says nothing
  });

  test('asks the person\'s own questions with it, says what went wrong, and keeps the result with its day', () => {
    expect(said.out).toContain('Your own 3 questions: 2 right. On 18 Dec 2026: 1 of 2.\n');
    expect(said.out).toContain('   Right on 18 Dec 2026, wrong now: "who sells the bread". You meant ~/notes/2026-03-05.md\n      I ');
    expect(said.out).toContain('   Not asked: "what was on the old page". Its note is not there any more: ~/notes/gone.md\n');
    expect(said.out).toContain('   I cannot read line 3 of ~/arra/.arra/friend.jsonl.\n');
    const lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n');
    expect(lines.slice(0, QUESTIONS.length)).toEqual(QUESTIONS);
    expect(lines.slice(QUESTIONS.length).map((line) => JSON.parse(line))).toEqual([
      { day: expect.stringMatching(/^\d{4}-\d\d-\d\d$/), right: ['where is the spare key', 'passport number'], wrong: ['who sells the bread'] }]);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600); // it was made by hand, for everybody to read
  });

  test('the live port was asked for nothing but whether an arra is there', () => {
    expect([...new Set(here.refused())].filter((asked) => asked !== '/api/v1/ping')).toEqual([]);
  });
});
