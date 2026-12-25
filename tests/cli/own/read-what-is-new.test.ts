/** What changed in a folder is known at the next question: new, changed, moved, gone and back. Nothing watches in between, and no file is touched. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { indexOf, known, stateOf, wordsIn } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('new'), at = (name: string) => path.join(here.home, name), names = () => Object.keys(known(here.root)).sort();
const move = (from: string, to: string) => { fs.mkdirSync(path.dirname(at(to)), { recursive: true }); fs.renameSync(at(from), at(to)); };
here.put('notes/harbour.md', 'The harbour master is Somsak.\n');
here.put('notes/bakery.md', 'The bakery opens at six.\n');
here.put('work/hours.md', 'Work begins at nine.\n');
function uses(name: string): number {
  const index = indexOf(here.root);
  try { return (index.query('SELECT usage_count AS n FROM oracle_documents WHERE source_file = ?').get(name) as { n: number }).n; } finally { index.close(); }
}
const harbour = async () => (await here.arra(['who', 'is', 'the', 'harbour', 'master'])).out;

test('a changed note is found by its new words, and the old ones are nowhere', async () => {
  await here.arra(['notes']);
  await here.arra(['work']);
  here.put('notes/harbour.md', 'The harbour master is Wichai.\n');
  const before = stateOf(at('notes')), out = await harbour();
  expect(out).toContain('(1 new or changed note in ~/notes)');
  expect(out).toContain('The harbour master is Wichai.');
  expect(known(here.root)['mine/notes/harbour.md']).toBe('The harbour master is Wichai.');
  expect(stateOf(at('notes'))).toEqual(before);
});

test('a file whose clock went back is read all the same: its words are other ones', async () => {
  here.put('notes/harbour.md', 'The harbour master is Preeda.\n');
  fs.utimesSync(at('notes/harbour.md'), new Date('2001-01-01'), new Date('2001-01-01'));
  expect(await harbour()).toContain('The harbour master is Preeda.');
});

test('one that only got a new date is no news', async () => {
  fs.utimesSync(at('notes/harbour.md'), new Date(), new Date());
  expect(await harbour()).not.toContain('new or changed');
});

test('a note that moved, also to another folder that is read, keeps its count of uses', async () => {
  const question = ['when', 'does', 'the', 'bakery', 'open'];
  for (let i = 0; i < 2; i++) await here.arra(question);
  const used = uses('mine/notes/bakery.md');
  expect(used).toBeGreaterThan(1);
  move('notes/bakery.md', 'work/shops/bread.md');
  const { out } = await here.arra(question);
  expect(out).toContain('(~/notes/bakery.md is ~/work/shops/bread.md now)');
  expect(out).not.toContain('new or changed');
  expect(out).not.toContain('gone');
  expect(names()).toEqual(['mine/notes/harbour.md', 'mine/work/hours.md', 'mine/work/shops/bread.md']);
  expect(uses('mine/work/shops/bread.md')).toBe(used + 1);
});

test('one that is gone leaves the index, and its words are put aside where it is said', async () => {
  fs.rmSync(at('notes/harbour.md'));
  const out = await harbour(), [, place] = /\(1 file is gone from ~\/notes, the words kept in ~\/(.*)\)/.exec(out)!;
  expect(out).toContain('I found no note about that.');
  expect(names()).not.toContain('mine/notes/harbour.md');
  expect(wordsIn(at(place!), ['The harbour master is Preeda.'])).toHaveLength(1);
});

test('one that came back is a note again', async () => {
  here.put('notes/harbour.md', 'The harbour master is Preeda.\n');
  expect(await harbour()).toContain('The harbour master is Preeda.');
});

test('a note that holds nothing any more is let go, its words put aside', async () => {
  here.put('notes/harbour.md', '');
  expect(await harbour()).toContain('I found no note about that.');
  expect(names()).not.toContain('mine/notes/harbour.md');
});
