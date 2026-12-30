/** Names as a disk writes them: Thai and accents in the long spelling of a Mac, a folder named with other capitals, a sign that moves the cursor. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { known } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('names');

test('a name in the long spelling is found, and its file can be opened by what is said', async () => {
  const name = 'café น้ำ.md'.normalize('NFD');
  here.put(`notes/${name}`, 'The corner table is always ours.\n');
  expect((await here.arra(['notes'])).out).toContain('Read ~/notes: 1 note.');
  const { out } = await here.arra(['corner', 'table']), [, said] = /~\/(notes\/.*\.md),/.exec(out)!;
  expect(fs.existsSync(path.join(here.home, said!))).toBe(true);
});

test('two names that differ only in capitals are two notes where the disk keeps both', async () => {
  here.put('two/Boat.md', 'The big boat is red.\n');
  here.put('two/boat.md', 'The small boat is blue.\n');
  const kept = fs.readdirSync(path.join(here.home, 'two')).length;
  expect((await here.arra(['two'])).out).toContain(`Read ~/two: ${kept === 1 ? '1 note' : '2 notes'}.`);
  expect(Object.keys(known(here.root)).filter((name) => name.startsWith('mine/two/'))).toHaveLength(kept);
});

test('a folder named with other capitals is the same folder on a disk that takes it for one', async () => {
  const same = fs.existsSync(path.join(here.home, 'NOTES')), { out } = await here.arra(['./NOTES']);
  expect(out).toContain(same ? 'Read again ~/notes: 1 note, nothing new.' : 'There is no folder ~/NOTES.');
});

test('a name with a line end or a sign for the terminal in it stays on its line', async () => {
  here.put('odd/a\nb\x1b[31m.jpg', 'x');
  here.put('odd/note.md', 'The mill stands by the river.\n');
  expect((await here.arra(['odd'])).out).toContain('1 other file: a?b?[31m.jpg (.jpg; I read .md and .txt)');
});
