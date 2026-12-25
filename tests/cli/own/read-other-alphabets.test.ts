/** A note is read whatever program wrote it: UTF-8 with a mark before it, UTF-16, one byte for a letter, line ends of Windows. A guess is said. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { known } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('alphabets'), folder = path.join(here.home, 'notes');
const wide = (text: string, bigEndian = false) => { const bytes = Buffer.from(text, 'utf16le'); return bigEndian ? bytes.swap16() : bytes; };
/** Thai in one byte for a letter, as Windows wrote it (its letters stand in the order of Unicode, from 0xa1 on). */
const oldThai = (text: string) => Buffer.from([...text].map((letter) => (letter > '\x7f' ? letter.codePointAt(0)! - 0x0e01 + 0xa1 : letter.codePointAt(0)!)));
const files: Record<string, [bytes: Buffer, words: string]> = {
  'mark.md': [Buffer.from('\ufeffThe museum closes on Mondays.\n'), 'The museum closes on Mondays.'],
  'wide.md': [wide('\ufeffThe lighthouse keeper retired in May.\r\n'), 'The lighthouse keeper retired in May.'],
  'wide-big.md': [wide('\ufeffThe ferry captain likes jazz.\n', true), 'The ferry captain likes jazz.'],
  'wide-no-mark.txt': [wide('The old bakery sells rye bread.\n'), 'The old bakery sells rye bread.'],
  'western.txt': [Buffer.from('Le café près du port ferme à minuit.\n', 'latin1'), 'Le café près du port ferme à minuit.'],
  'thai.txt': [oldThai('ร้านตัดผมปิดวันพุธ\n'), 'ร้านตัดผมปิดวันพุธ'],
  'windows.md': [Buffer.from('High tide is at nine.\r\n\r\nLow tide is at three.\r\n'), 'High tide is at nine.\n\nLow tide is at three.'],
};

test('each is in the index with its own words, and the guess is said', async () => {
  fs.mkdirSync(folder);
  for (const [name, [bytes]] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), bytes);
  const { out } = await here.arra(['notes']), words = known(here.root);
  for (const [name, [, text]] of Object.entries(files)) expect(words[`mine/notes/${name}`]).toBe(text);
  expect(out).toContain(`Read ~/notes: ${Object.keys(files).length} notes.`);
  expect(out).toContain('2 files do not say in which alphabet they are written, like thai.txt: I guessed.');
});

test('a question finds them', async () => {
  expect((await here.arra(['lighthouse', 'keeper'])).out).toContain('The lighthouse keeper retired in May.');
  expect((await here.arra(['ร้านตัดผม'])).out).toContain('ร้านตัดผมปิดวันพุธ');
});
