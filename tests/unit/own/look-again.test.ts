/**
 * A big folder is looked at by the stamps of the folders in it (walk.ts, `lookAgain`), without opening those that did not change. Whatever happened there,
 * it finds the same notes as a whole look, or says that it takes one.
 */
import { afterEach, beforeEach, expect, setSystemTime, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { lookAgain, walkNotes, type Before } from '@/own/walk.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

let root: string, before: Before;
const at = (name: string) => path.join(root, name);
const put = (name: string, words: string) => { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), words); };
beforeEach(() => {
  root = fs.realpathSync(tempDir('look-again-'));
  for (const name of ['a.md', 'one/b.md', 'one/two/c.md', 'one/two/three/d.md', 'other/e.md']) put(name, `The words of ${name}.\n`);
  setSystemTime(new Date(Date.now() + 3000)); // what changed less than 2 s before a look has no stamp
  const { notes, dirs } = walkNotes(root);
  before = { files: notes.keys(), dirs };
});
afterEach(() => { setSystemTime(); });

test('nothing changed: no folder is opened, and every note is there with the stamp it had', () => {
  const whole = walkNotes(root), opened = spyOn(fs, 'readdirSync'), quick = lookAgain(root, {}, before);
  expect(opened).toHaveBeenCalledTimes(0);
  opened.mockRestore();
  expect([...quick!.notes].sort()).toEqual([...whole.notes].sort());
  expect([...whole.notes.values()].every(Boolean)).toBe(true);
});

const changes: Record<string, () => void> = {
  'a new note': () => put('one/two/new.md', 'New.\n'),
  'new words in a note': () => put('one/two/three/d.md', 'Other words.\n'),
  'a note is gone': () => fs.rmSync(at('one/b.md')),
  'a note has another name': () => fs.renameSync(at('one/b.md'), at('one/z.md')),
  'a new folder with a folder of notes in it': () => put('new/deep/n.md', 'New.\n'),
  'a note holds nothing any more': () => put('other/e.md', ''),
  'a note became too big': () => put('other/e.md', 'x'.repeat(3 * 1024 * 1024)),
};
for (const [name, change] of Object.entries(changes)) test(`${name}: the same notes as a whole look`, () => {
  change();
  const quick = lookAgain(root, {}, before), whole = walkNotes(root);
  expect([...quick!.notes].sort()).toEqual([...whole.notes].sort());
});

const takesAWholeLook: Record<string, () => void> = {
  'a folder became a git clone': () => put('one/.git/HEAD', 'ref\n'),
  'a ψ came': () => put('one/ψ/memory/x.md', 'X.\n'),
  'a folder is gone': () => fs.renameSync(at('one/two'), `${root}-gone-two`),
  'a folder moved': () => fs.renameSync(at('one/two'), at('other/two')),
  'a folder has other capitals now': () => fs.renameSync(at('one'), at('ONE')),
  'a folder is a link now': () => { fs.renameSync(at('one'), at('.one')); fs.symlinkSync(at('.one'), at('one')); },
  'a folder is a file now': () => { fs.renameSync(at('one'), at('.one')); put('one', 'A text.\n'); },
  'the folder itself is gone': () => fs.renameSync(root, `${root}-gone`),
};
for (const [name, change] of Object.entries(takesAWholeLook)) test(`${name}: it says that it takes a whole look`, () => {
  change();
  expect(lookAgain(root, {}, before)).toBeNull();
});
