/** When the words could not be written as a file, nothing says "Kept.": the words are printed again, whole, with the reason and what to do about it. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';

const WORDS = 'The "blue" goose is called Berta.\nShe bites, and only on Sundays.';
async function withArra(name: string): Promise<OwnArra> {
  const own = ownArra(name);
  await own.arra(['remember', 'the', 'ladder', 'is', 'red']);
  return own;
}
const NOT_KEPT = (why: string) => `I could NOT keep that. ${why}\nHere are your words again, so that they are not lost:\n\n${WORDS}\n`;

describe('words that could not be written', () => {
  test('a folder that may not be written: the line that is printed lets me write in it', async () => {
    const own = await withArra('not-kept-closed'), told = path.join(own.root, 'told');
    fs.chmodSync(told, 0o555);
    const { code, out } = await own.arra(['remember', WORDS]);
    expect(out).toBe(NOT_KEPT('I may not write in ~/arra. To let me: chmod -R u+rwX ~/arra'));
    expect(code).toBe(1);
    expect((await own.type(/To let me: (.+)/.exec(out)![1]!)).code).toBe(0);
    expect((await own.arra(['remember', WORDS])).out).toStartWith('Kept.\n');
  });

  test('a full disk: no beginning of a note is left behind', async () => {
    const own = await withArra('not-kept-full'), told = path.join(own.root, 'told'), before = fs.readdirSync(told);
    const { code, out } = await own.arra(['remember', WORDS], { preload: path.resolve(import.meta.dir, '../../_support/full-disk.ts') });
    expect(out).toBe(NOT_KEPT('The disk is full. Your notes are not touched. Make room. Then type the same once more.'));
    expect(code).toBe(1);
    expect(fs.readdirSync(told)).toEqual(before);
  });

  test('something else has the name of the folder', async () => {
    const own = await withArra('not-kept-file'), told = path.join(own.root, 'told');
    fs.renameSync(told, `${told}-away`);
    fs.writeFileSync(told, 'a file of somebody');
    const { code, out } = await own.arra(['remember', WORDS]);
    expect(out).toStartWith('I could NOT keep that. ');
    expect(out).toEndWith(`\n\n${WORDS}\n`);
    expect(out).not.toContain('Kept.');
    expect(code).toBe(1);
    expect(fs.readFileSync(told, 'utf8')).toBe('a file of somebody');
  });
});
