/**
 * The file with a person's own questions: his alone to read, open to what he writes into it by hand, and a line he got wrong costs nothing but that line.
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
  const now: OwnResult = {
    today: { day: '2026-12-25', right: ['a', 'b', 'c'], wrong: ['who is Lek', key.q] }, before: day, unsure: 1,
    gone: [{ q: 'old page', note: '~/notes/gone.md' }], unread: [4],
    said: new Map([['who is Lek', 'I said that I have no note.'], [key.q, 'I was sure: The key of the shed is with Ton.']]),
  };

  test('says how many are right, how it was the time before, and marks what was right then', () => {
    expect(ownLines(now)).toEqual([
      'Of your own 5 questions I answer 3 right, 1 of them after "I am not sure". The time before, on 18 Dec 2026, it was 1 of 1.',
      '   Wrong: "who is Lek" I said that I have no note.',
      '   Not any more: "where is the spare key" I was sure: The key of the shed is with Ton.',
      '   Not asked: "old page". Its note is not there any more: ~/notes/gone.md',
      `   I cannot read line 4 of ${at(ownFile())}.`,
    ]);
  });

  test('says nothing of a result when none could be asked', () => {
    const none = { ...now, today: { day: '2026-12-25', right: [], wrong: [] }, unread: [] };
    expect(ownLines(none)).toEqual(['   Not asked: "old page". Its note is not there any more: ~/notes/gone.md']);
  });
});
