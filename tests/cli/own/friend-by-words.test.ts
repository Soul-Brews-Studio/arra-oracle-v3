/**
 * `arra friend` as it is typed, on a machine without an embedder: it has to end within seconds, say every number, and stand above a floor that the search of
 * today clears with room and a worse one does not. The person's own questions are asked with it.
 */
import { beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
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
let said: Said, took = 0;
/** The two numbers that stand on the page after these words. */
function share(words: string): [some: number, all: number] {
  const [, some, all] = new RegExp(`^ *${words}[ (]+(\\d+) of (\\d+)`, 'm').exec(said.out)!;
  return [Number(some), Number(all)];
}

beforeAll(async () => {
  here.put('notes/2026-03-05.md', 'The spare key hangs behind the blue cupboard.\n');
  here.put('notes/2026-03-06.md', 'We buy bread at Tanin market on Saturday mornings, Mali sells it.\n');
  await here.arra(['notes']);
  fs.writeFileSync(file, QUESTIONS.join('\n'), { mode: 0o644 });
  const started = performance.now();
  said = await here.arra(['friend']);
  took = performance.now() - started;
}, 60_000);

describe('arra friend, by words only', () => {
  test('ends well, says how it searches, and measures every life', () => {
    expect(said.code).toBe(0);
    expect(said.out).toStartWith('Of 100 things you ask me, about ');
    expect(said.out).toContain('Measured now on 6 made-up lives: ');
    expect(said.out).toContain('I search by words only');
    expect(said.out).not.toContain('Not measured');
    expect(took).toBeLessThan(45_000); // a few seconds on the machine it was written on
  });

  test('has a line for each thing a person needs to know', () => {
    const names = [
      'what I was told', 'after "I am not sure"', 'in the same words', 'in other words', 'in the other language', 'changed since',
      'from a long note', 'what nobody told me', 'on the screen', 'told, then closed', 'lives kept back', 'a question takes', 'your own notes',
    ];
    expect(names.filter((name) => !new RegExp(`^ +${name} +\\d`, 'm').test(said.out))).toEqual([]);
  });

  test('stands above the floor, which a search that takes the last hit for the first one does not', () => {
    const [same, ofSame] = share('in the same words'), [atOnce, told] = share('told, then closed');
    const [wrong, sure] = share('When I sound sure, I am wrong about \\d+ times in 100');
    expect(same / ofSame).toBeGreaterThanOrEqual(0.8); // 0.85 on 25 Dec 2026, 0.78 with the hits in the other order
    expect(wrong / sure).toBeLessThanOrEqual(0.38); // 0.34 and 0.39
    expect(atOnce / told).toBeGreaterThanOrEqual(0.37); // 0.42 and 0.36
    expect(said.out).not.toContain('I forget');
    expect(said.out).not.toContain('I mix people up');
  });

  test('asks the person\'s own questions with it, says what went wrong, and keeps the result with its day', () => {
    expect(said.out).toContain('Your own 3 questions: 2 right. On 18 Dec 2026: 1 of 2.\n');
    expect(said.out).toContain('   Right on 18 Dec 2026, wrong now: "who sells the bread"\n   What I said instead: arra friend --all\n');
    expect(said.out).toContain('   Not asked: "what was on the old page". Its note is not there any more: ~/notes/gone.md\n');
    expect(said.out).toContain('   I cannot read line 3 of ~/arra/.arra/friend.jsonl.\n');
    expect(said.out).not.toContain('What went wrong'); // no examples from the made-up lives: the person's own misses say more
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
