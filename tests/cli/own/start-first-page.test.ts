/** The first page is for somebody who has never heard of it: a few lines, each true on this machine, and each that can be typed works as it stands there. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';

/** Types a line of the page into a shell, where `arra` is this program. */
async function typed(here: OwnArra, line: string): Promise<{ code: number; out: string }> {
  const words = Bun.spawnSync(['bash', '-c', `printf '%s\\0' ${line.trim().replace(/^arra ?/, '')}`], { env: { HOME: here.home } }).stdout.toString();
  return here.arra(words.split('\0').slice(0, -1));
}
const commandsOf = (page: string) => page.split('\n').filter((line) => line.startsWith('   arra ')).map((line) => line.replace(/\s{2,}(?:\d|I |these).*$/, ''));

describe('on a machine without notes', () => {
  const here = ownArra('first-page');
  test('it says how to tell and how to ask, and both lines work', async () => {
    const { code, out } = await here.arra([]);
    expect(out).toBe([
      'I keep what you tell me, and find it when you ask. I know nothing yet.',
      'Tell me something, and ask for it when you need it:',
      '   arra remember "The spare key is with Auntie Muai."',
      '   arra "where is the spare key"',
      'Or type arra and the name of a folder of notes (.md, .txt): I read them.',
      'Everything I can do: arra help. The older commands: arra --help', ''].join('\n'));
    expect(code).toBe(0);
    const [tell, ask] = commandsOf(out);
    expect((await typed(here, tell!)).code).toBe(0);
    expect((await typed(here, ask!)).out).toStartWith('The spare key is with Auntie Muai.\n   you told me');
  });
});

describe('on a machine with notes', () => {
  const here = ownArra('first-page-notes');
  for (const [name, notes] of [['notes', 3], ['my work', 2], ['diary', 4], ['old', 1]] as const) {
    for (let n = 1; n <= notes; n++) here.put(`${name}/${n}.md`, `Note ${n} of ${name}.\n`);
  }
  here.put('photos/1.jpg', 'x');
  here.put('Documents/letters/1.md', 'x\n');

  test('it names the fullest folders with how many notes are in them', async () => {
    const { out } = await here.arra([]);
    expect(out.split('\n').slice(1, 7)).toEqual([
      'Give me a folder of notes (.md, .txt). I only read it:',
      '   arra ~/diary               4 notes', '   arra ~/notes               3 notes', `   arra "${here.home}/my work"  2 notes`,
      '   arra ~                     these, and what else I find in your home folder', '   arra ~/Documents           I did not look into it']);
  });

  test('every line of it works as it is typed there, and nobody\'s file is changed', async () => {
    const isTheirs = (name: string) => /\.(?:md|jpg)$/.test(name) && !name.startsWith('arra/');
    const files = () => fs.readdirSync(here.home, { recursive: true }).map(String).filter(isTheirs).sort();
    const before = files(), lines = commandsOf((await here.arra([])).out);
    expect(lines).toHaveLength(7);
    for (const line of lines) expect([line, (await typed(here, line)).code]).toEqual([line, 0]);
    expect(files()).toEqual(before);
  }, 30_000);
});

test('it fits a small window: twelve lines of eighty letters at most', async () => {
  const here = ownArra('first-page-small');
  for (const name of ['a', 'b', 'c', 'd', 'e', 'f']) here.put(`${name}/1.md`, 'x\n');
  here.put('Desktop/1.md', 'x\n');
  for (const words of [[], ['help']]) {
    const lines = (await here.arra(words)).out.trimEnd().split('\n');
    expect(lines.length).toBeLessThanOrEqual(12);
    expect(lines.filter((line) => line.length > 80)).toEqual([]);
  }
});

test('a question before there is anything gets the same page, and the exit code of no answer', async () => {
  const here = ownArra('first-page-question'), page = await here.arra([]), asked = await here.arra(['where is the spare key']);
  expect(asked).toEqual({ ...page, code: 1 });
  expect(fs.existsSync(path.join(here.home, 'arra'))).toBe(false);
});
