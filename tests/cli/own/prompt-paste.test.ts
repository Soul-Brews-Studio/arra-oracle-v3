/** Several lines that are pasted are one text, and nothing happens before Enter: a list that is pasted after `remember` is one note and not five questions. */
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('prompt-paste'), told = path.join(here.root, 'told');
beforeAll(async () => { await here.arra(['remember', 'The well is dry.']); });
/** As a terminal hands a paste over. */
const paste = (text: string) => `\x1b[200~${text.replaceAll('\n', '\r')}\x1b[201~`;

test('after remember it is one note of several lines', async () => {
  await here.atTerminal([], [['> ', 'remember '], ['remember ', paste('to buy on Friday:\n- milk\n- eggs')], ['- eggs', '\r'], ['Kept.', ''], ['> ', '\r']]);
  const notes = fs.readdirSync(told).map((name) => fs.readFileSync(path.join(told, name), 'utf8'));
  expect(notes).toHaveLength(2);
  expect(notes.find((note) => note.includes('milk'))).toContain('to buy on Friday:\n- milk\n- eggs');
}, 30_000);

test('in a terminal that does not mark a paste the lines are heard one after the other, each when the one before is done', async () => {
  const { shown } = await here.atTerminal([], [
    ['> ', 'how is the well\rremember the boat is at the pier\rwhere is the boat\r'], ['The well is dry.', ''], ['> remember the boat', ''], ['Kept.', ''],
    ['> where is the boat', ''], ['the boat is at the pier', ''], ['you told me', ''], ['> ', '\r'],
  ]);
  expect(shown).not.toContain('I found no note');
}, 30_000);

test('one that ends with a line break waits for Enter, too', async () => {
  const { shown } = await here.atTerminal([], [['> ', paste('remember the gate is green\n')], ['the gate is green', '\x03'], ['> ', '\r']]);
  expect(shown).not.toContain('Kept.');
  expect(fs.readdirSync(told).filter((name) => name.includes('gate'))).toEqual([]);
}, 30_000);
