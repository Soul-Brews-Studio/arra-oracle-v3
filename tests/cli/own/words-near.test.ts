/** A slip of the finger is answered as a question, and one line says which word is near: nothing is done that was perhaps not meant. */
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('near');
beforeAll(async () => { await here.arra(['remember', 'The well is dry.']); });

test.each([['agian', 'arra again'], ['serch', 'arra search'], ['frend', 'arra friend'], ['staus', 'arra status']])('arra %s', async (word, near) => {
  const { out } = await here.arra([word]);
  expect(out).toContain('I have no note about that.');
  expect(out).toEndWith(`(I took that for a question. There is also: ${near})\n`);
});

test('a word of ours that costs something is named before a longer line, too', async () => {
  expect((await here.arra(['remeber', 'the', 'gate', 'is', 'green'])).out).toContain('There is also: arra remember "..."');
  expect((await here.arra(['forget', 'the', 'well'])).out).toContain('There is also: arra forget that');
  expect(fs.readdirSync(path.join(here.root, 'told'))).toHaveLength(1); // nothing was kept, nothing taken out
  expect(fs.existsSync(path.join(here.root, '.before'))).toBe(false);
});

test('an ordinary word gets no such line', async () => expect((await here.arra(['wine'])).out).not.toContain('There is also'));
