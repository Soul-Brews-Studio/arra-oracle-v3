/**
 * The file with a person's own questions: theirs alone to read, open to what is written into it by hand, and a wrong line costs nothing but that line.
 * What came of them is kept with its day, so that one that was right before and is wrong now stands out.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import { add, isFile, ownFile, ownLines, readOwn, type OwnResult } from '@/own/friend/own-questions.ts';
import { at } from '@/own/say.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const key = { q: 'where is the spare key', note: '~/notes/2026-03-05.md' }, nobody = { q: 'passport number', note: null };
const day = { day: '2026-12-18', right: [key.q], wrong: [] };
const modeOf = (file: string) => fs.statSync(file).mode & 0o777;

beforeEach(() => fs.rmSync(ownFile(), { force: true }));

describe('the file with a person\'s own questions', () => {
  test('is made for its owner alone, and stays so', () => {
    add(key);
    expect(modeOf(ownFile())).toBe(0o600);
    fs.chmodSync(ownFile(), 0o644);
    add(nobody);
    expect(modeOf(ownFile())).toBe(0o600);
  });

  test('takes a line after one that was written by hand without its end', () => {
    fs.writeFileSync(ownFile(), JSON.stringify(key));
    add(day);
    expect(readOwn()).toEqual({ questions: [key], days: [day], unread: [] });
  });

  test('a line that is none is named by its number, and the others count', () => {
    const lines = ['', JSON.stringify(key), 'where is it', '{"q": ""}', '{"q": "without a note"}', 'null', JSON.stringify(nobody), '[1]'];
    fs.writeFileSync(ownFile(), lines.join('\n'));
    expect(readOwn()).toEqual({ questions: [key, nobody], days: [], unread: [3, 4, 5, 6, 8] });
  });

  test('without a file there is no question', () => expect(readOwn()).toEqual({ questions: [], days: [], unread: [] }));

  test('a note is meant by its place, however that is written', () => {
    const folder = tempDir('own-notes-', process.env.HOME), file = `${folder}/2026-03-05.md`;
    fs.writeFileSync(file, 'The spare key hangs behind the cupboard.\n');
    fs.symlinkSync(folder, `${folder}-link`);
    expect([file, at(file), `${folder}-link/2026-03-05.md`, `${folder}/./2026-03-05.md`].filter((note) => !isFile(note, file))).toEqual([]);
    expect([isFile(null, file), isFile(file, null), isFile('~/2026-03-05.md', file)]).toEqual([false, false, false]);
  });
});

describe('what came of them', () => {
  const missed: OwnResult['missed'] = [
    { q: 'who is Lek', note: '~/notes/pipes.md', said: 'I said that I found no note.' },
    { q: 'our bank', note: null, said: 'I was not sure: We sat on a bank.' },
    { q: 'the blue car', note: '~/notes/car.md', said: 'I was sure: The car is red.' },
    { ...key, said: 'I was sure: The key of the shed is with Ton.', rightOn: '2026-12-18' },
  ];
  const now: OwnResult = {
    today: { day: '2026-12-25', right: ['a', 'b', 'c'], wrong: missed.map(({ q }) => q) }, before: day, unsure: 1, missed,
    gone: [{ q: 'old page', note: '~/notes/gone.md' }], unread: [4],
  };
  const lost = [
    '   Right on 18 Dec 2026, wrong now: "where is the spare key". You meant ~/notes/2026-03-05.md',
    '      I was sure: The key of the shed is with Ton.',
  ];
  const others = [
    '   Wrong: "who is Lek". You meant ~/notes/pipes.md',
    '      I said that I found no note.',
    '   Wrong: "our bank". You never told me that.',
    '      I was not sure: We sat on a bank.',
    '   Wrong: "the blue car". You meant ~/notes/car.md',
    '      I was sure: The car is red.',
  ];
  const last = ['   Not asked: "old page". Its note is not there any more: ~/notes/gone.md', `   I cannot read line 4 of ${at(ownFile())}.`];

  const first = 'Your own 7 questions: 3 right (1 not sure). On 18 Dec 2026: 1 of 1.';

  test('says how many are right and how it was the time before; what was right once comes first, with that day', () => {
    expect(ownLines(now, true)).toEqual([first, ...lost, ...others, ...last]);
  });

  test('on the page only a few of them stand, each on one line of a small window', () => {
    expect(ownLines(now)).toEqual([
      first, '   Right on 18 Dec 2026, wrong now: "where is the spare key"', '   Wrong: "who is Lek"',
      '   And 2 more. What I said instead: arra friend --all', ...last,
    ]);
    const long = { ...missed[3]!, q: 'where did we put the spare key of the shed behind the house of grandmother' };
    const lines = ownLines({ ...now, missed: [long], gone: [], unread: [] }).slice(1);
    expect(lines).toEqual(['   Right on 18 Dec 2026, wrong now: "where did we put the spare key of the ..."', '   What I said instead: arra friend --all']);
    expect(lines[0]!.length).toBeLessThanOrEqual(80);
  });

  test('says nothing of a result when none could be asked', () => {
    const none = { ...now, today: { day: '2026-12-25', right: [], wrong: [] }, missed: [], unread: [] };
    expect(ownLines(none)).toEqual(['   Not asked: "old page". Its note is not there any more: ~/notes/gone.md']);
  });
});
