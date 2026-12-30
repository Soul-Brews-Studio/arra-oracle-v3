// A count holds only notes the caller may read (#3521, #3516). A word of the question that stands only in a private space is
// in no note for everybody else: 30 private notes with it change no share and no order outside that space; the same notes
// in the caller's own space do. The counts are kept 10 minutes, so the clock is moved past that before each second question.
// (The share is compared, not the score: bm25 is the keyword index's own number and counts every row of the index.)
import { afterAll, expect, setSystemTime, test } from 'bun:test';
import { far, http, ids, mcp, note, space, sqlite, store } from './_fixture.ts';
import { noteShare } from '@/search/blend.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

process.env.ORACLE_PRIVATE_SPACES = 'vault-b';
space('vault-b');
note('heron-first', 'heron on the weir at dawn');
note('heron-second', 'a heron, seen from the mill');
note('weir', 'weir repairs after the flood');
for (let i = 0; i < 12; i++) note(`filler-${i}`, `mill log ${i}`);
store.near = [['weir', far(0.7)], ['heron-second', far(0.65)], ['heron-first', far(0.5)], ['filler-0', far(0.4)]];
const question = 'heron lantern';
const seen = ['heron-first', 'heron-second', 'weir'];
const shares = () => { const share = noteShare(sqlite, question, seen.map((id) => ({ id }))); return seen.map(share); };
const answer = async () => JSON.stringify([ids(await http(question)), ids(await mcp(question))]);
let minutes = 0;
const later = () => setSystemTime(new Date(Date.now() + (minutes += 11) * 60_000));
afterAll(() => setSystemTime());

test('30 private notes with a word of the question: the same shares and the same order, before and after', async () => {
  const [before, order] = [shares(), await answer()];
  expect(before[0]).toBeGreaterThan(0);
  expect(before[0]).toBeLessThan(0.5); // `lantern` stands in no note the caller may read: it weighs most, and no note has it
  for (let i = 0; i < 30; i++) note(`private-${i}`, `lantern stock ${i}`, 'vault-b');
  later();
  expect(shares()).toEqual(before);
  expect(await answer()).toBe(order);
});

test('inside the private space the same 30 notes are counted', () => {
  const inside = runWithTenant('vault-b', () => noteShare(sqlite, question, [{ id: 'private-0' }])('private-0'));
  expect(inside).toBeGreaterThan(0);
  expect(inside).toBeLessThan(0.1); // there `lantern` is in every note, the common word; `heron` is in none
});

test('the same 30 notes in the caller\'s own space do move the shares: the count is alive', () => {
  const before = shares();
  for (let i = 0; i < 30; i++) note(`own-${i}`, `lantern stock ${i}`);
  later();
  expect(shares()[0]).toBeGreaterThan(before[0]! + 0.3);
});

test('a named space counts its own notes, not the default space\'s', () => {
  space('reading-room');
  note('r-both', 'heron lantern', 'reading-room');
  note('r-heron', 'heron', 'reading-room');
  later();
  const share = (id: string) => noteShare(sqlite, question, [{ id }])(id);
  // In the room `heron` stands in both notes and `lantern` in one: a note with only `heron` holds the smaller part of the weight.
  expect(runWithTenant('reading-room', () => share('r-heron'))).toBeLessThan(0.5);
  // In the default space `lantern` stands in 30 notes and `heron` in 2: there the same word is nearly the whole weight.
  expect(share('heron-first')).toBeGreaterThan(0.8);
});
