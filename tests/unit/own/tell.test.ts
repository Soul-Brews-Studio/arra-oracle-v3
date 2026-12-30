/** The file of what is told: its name is one that every disk takes, however long the words are, and nothing of them is lost. */
import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { today } from '@/own/place-and-day.ts';
import { tell } from '@/own/tell.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const before = process.env.ORACLE_REPO_ROOT;
beforeEach(() => { process.env.ORACLE_REPO_ROOT = tempDir('tell-'); });
afterAll(() => { if (before === undefined) delete process.env.ORACLE_REPO_ROOT; else process.env.ORACLE_REPO_ROOT = before; });
const nameOf = (words: string) => path.basename(tell(words).file);

describe('tell', () => {
  test('20,000 letters: all of them are in the file, and its name is short', () => {
    const words = 'The long letter speaks of ducks, geese and barns. '.repeat(400).trim(), { file } = tell(words);
    expect(words.length).toBeGreaterThan(19_900);
    expect(fs.readFileSync(file, 'utf8')).toBe(`${words}\n`);
    expect(Buffer.byteLength(path.basename(file))).toBeLessThan(100);
  });

  test('the longest name in Thai still fits: a disk counts bytes, and takes 255', () => {
    expect(Buffer.byteLength(nameOf('กุญแจสำรองอยู่กับป้าหมวยที่บ้านหลังเก่าริมแม่น้ำ'.repeat(20)))).toBeLessThan(200);
  });

  test('nothing in a name that a Mac or a Linux disk, or a shell, has another use for', () => {
    const names = ['a/b\\c:d*e?"f<g>h|i', '../../etc/passwd', '.hidden', '-rf ~', 'CON', 'tab\there', 'end. ', '$HOME `ls` $(ls)'].map(nameOf);
    for (const name of names) expect(name).toMatch(new RegExp(`^${today()}_[\\p{L}\\p{M}\\p{N}-]+\\.md$`, 'u'));
  });

  test('two that begin alike and are not the same get two files', () => {
    const long = 'the same first words that are longer than any name can be '.repeat(3), names = [nameOf(`${long}one`), nameOf(`${long}two`)];
    expect(names[1]).toBe(names[0]!.replace('.md', '-2.md'));
  });
});
