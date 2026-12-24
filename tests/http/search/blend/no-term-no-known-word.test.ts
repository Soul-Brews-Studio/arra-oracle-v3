// Two questions the share must not trip over (#3521). One whose words stand in no note: no word is left out, nothing is
// divided by zero, and the answer is the meaning list in its own order. One without any term (one letter, only signs):
// the share is 1, so the keyword hits keep their own order.
import { expect, test } from 'bun:test';
import { far, http, ids, mcp, note, sqlite, store } from './_fixture.ts';
import { blend, noteShare, questionTerms } from '@/search/blend.ts';

note('first', 'salt marsh at low tide');
note('second', 'reed beds in the estuary');
note('third', 'a heron by the weir');
store.near = [['first', far(0.8)], ['second', far(0.7)], ['third', far(0.6)]];

for (const [door, ask] of [['HTTP', http], ['MCP', mcp]] as const) {
  test(`${door}: words that stand in no note: the meaning order stays and every score is a number`, async () => {
    const hits = await ask('zzyxq wvkpl');
    expect(ids(hits)).toEqual(['first', 'second', 'third']);
    for (const hit of hits) expect(hit.score > 0 && hit.score < 1).toBe(true);
  });
}

test('a keyword hit that holds none of the unknown words has share 0, not NaN', () => {
  const share = noteShare(sqlite, 'zzyxq wvkpl', [{ id: 'third' }]);
  expect(share('third')).toBe(0);
  const out = blend([{ id: 'third', score: 0.9 }], [{ id: 'first', score: 0.8 }, { id: 'second', score: 0.7 }, { id: 'third', score: 0.6 }], share);
  expect(out.map((row) => row.id)).toEqual(['first', 'second', 'third']);
  for (const row of out) expect(Number.isFinite(row.score)).toBe(true);
});

test('a question without any term: share 1, and the keyword hits keep their order', () => {
  for (const question of ['a ?', '?? !', 'x']) {
    expect(questionTerms(question)).toEqual([]);
    const share = noteShare(sqlite, question, [{ id: 'third' }, { id: 'second' }]);
    expect([share('third'), share('second')]).toEqual([1, 1]);
    const out = blend([{ id: 'third', score: 0.5 }, { id: 'second', score: 0.4 }], [{ id: 'first', score: 0.1 }], share);
    expect(out.map((row) => row.id)).toEqual(['third', 'second', 'first']);
  }
});
