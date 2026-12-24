// A count holds only notes the caller may read (#3521), and a closed row is one nobody but its owner may read (src/indexer/closed-notes.ts):
// the copy an older index run made of a private note lies in the default space with the note's words in it. A word that stands only in
// such copies is in no note: they change no share and no order. The same rows, open again, do. The counts are kept 10 minutes and as long
// as the closed list is the same one, so the clock is moved past that before each second question.
import { afterAll, expect, setSystemTime, test } from 'bun:test';
import { far, http, ids, mcp, note, space, sqlite, store } from './_fixture.ts';
import { storeClosed } from '@/indexer/closed-notes.ts';
import { noteShare } from '@/search/blend.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

process.env.ORACLE_PRIVATE_SPACES = 'vault-b';
space('vault-b');
note('heron-first', 'heron on the weir at dawn');
note('heron-second', 'a heron, seen from the mill');
note('weir', 'weir repairs after the flood');
for (let i = 0; i < 12; i++) note(`filler-${i}`, `mill log ${i}`);
store.near = [['weir', far(0.7)], ['heron-second', far(0.65)], ['heron-first', far(0.5)], ['filler-0', far(0.4)]];
const question = 'heron lantern', seen = ['heron-first', 'heron-second', 'weir'], copies = Array.from({ length: 30 }, (_, i) => `copy-${i}`);
const shares = () => { const share = noteShare(sqlite, question, seen.map((id) => ({ id }))); return seen.map(share); };
const answer = async () => JSON.stringify([ids(await http(question)), ids(await mcp(question))]);
let minutes = 0;
const later = () => setSystemTime(new Date(Date.now() + (minutes += 11) * 60_000));
afterAll(() => setSystemTime());

test('30 closed copies with a word of the question: the same shares and the same order for everybody, before and after', async () => {
  const [before, order] = [shares(), await answer()];
  for (const id of copies) note(id, `lantern stock of ${id}`);
  storeClosed(sqlite, { rows: copies, files: {} });
  later();
  expect(shares()).toEqual(before);
  expect(await answer()).toBe(order);
  expect(runWithTenant('default', shares)).toEqual(before);
});

test('the same rows, open again: they count, and at once, for the list is another one', () => {
  const before = shares();
  storeClosed(sqlite, { rows: [], files: {} });
  expect(shares()[0]).toBeGreaterThan(before[0]! + 0.3);
});
