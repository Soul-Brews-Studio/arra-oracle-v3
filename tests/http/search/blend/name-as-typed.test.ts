// A name is found and counted by the text as it is typed, signs included, case ignored (#3521). The phrase of its parts
// is only the quick filter: it also finds notes that hold the parts side by side, and those do not hold the name.
import { expect, test } from 'bun:test';
import { far, http, ids, mcp, note, space, sqlite, store } from './_fixture.ts';
import { noteCounts } from '@/search/common-terms.ts';
import { defaultSpaceSql } from '@/search/filters-sql.ts';
import { noteShare, questionTerms } from '@/search/blend.ts';

note('typed', 'SQLite/FTS5: the keyword index is SQLite/FTS5.');
for (let i = 0; i < 4; i++) note(`side-by-side-${i}`, `what sqlite fts5 is for, part ${i} of a long note about the harbour office and its tide tables`);
note('camel', 'Call distillTrace after the session ends.');
note('camel-parts', 'how to distill a trace: distill, trace, distill trace');
for (let i = 0; i < 10; i++) note(`filler-${i}`, `tide table ${i}`);
const question = 'what is SQLite/FTS5 for';
const all = ['typed', 'side-by-side-0', 'side-by-side-1', 'side-by-side-2', 'side-by-side-3'];

test('the count of a name is the notes that hold it as typed, not the ones its phrase finds', () => {
  const [name] = questionTerms(question);
  expect(name).toMatchObject({ text: 'sqlite/fts5', name: true, match: '"sqlite fts5"' });
  const counts = noteCounts(sqlite, { key: 'default', ...defaultSpaceSql('d') });
  expect(counts.holding(name!.match)).toBe(5);
  expect(counts.holding(name!.match, name!.text)).toBe(1);
});

test('the note with the name as typed holds most of the weight, a note with its parts side by side little', () => {
  const share = noteShare(sqlite, question, all.map((id) => ({ id })));
  expect(share('typed')).toBeGreaterThan(0.8);
  for (const id of all.slice(1)) expect(share(id)).toBeLessThan(0.2);
});

test('a name with a capital inside is found whatever its case, and not by its parts', () => {
  const share = noteShare(sqlite, 'how do I use distillTrace', [{ id: 'camel' }, { id: 'camel-parts' }]);
  expect(share('camel')).toBeGreaterThan(0.6);
  expect(share('camel-parts')).toBeLessThan(0.2);
});

test('a name in a private space is counted there only: for everybody else it stands in no note', async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'vault-n';
  space('vault-n');
  const term = questionTerms('where is tide-gauge/v2')[0]!;
  const counts = () => noteCounts(sqlite, { key: `default ${Math.random()}`, ...defaultSpaceSql('d') }).holding(term.match, term.text);
  expect(counts()).toBe(0);
  for (let i = 0; i < 5; i++) note(`private-name-${i}`, `tide-gauge/v2 reading ${i}`, 'vault-n');
  expect(counts()).toBe(0);
  note('own-name', 'the tide-gauge/v2 manual');
  expect(counts()).toBe(1);
});

for (const [door, ask] of [['HTTP', http], ['MCP', mcp]] as const) {
  test(`${door}: the note that holds the name as typed is first, though another is nearer by meaning`, async () => {
    store.near = [['side-by-side-0', far(0.7)], ['typed', far(0.69)], ...all.slice(2).map((id, i): [string, number] => [id, far(0.6 - i * 0.01)])];
    expect(ids(await ask('SQLite/FTS5'))[0]).toBe('typed');
  });
}
