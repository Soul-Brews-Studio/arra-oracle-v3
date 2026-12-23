// A note that holds one common word of the question, and stands at meaning place 148, is a chance match: it stays below
// the right note, which the meaning list holds at place 1 and no keyword finds (#3521). The old blend gave the chance
// match nearly the whole keyword score and the bonus for "found by both".
import { expect, test } from 'bun:test';
import { far, http, ids, mcp, note, store } from './_fixture.ts';

process.env.ORACLE_RETRIEVE_DEPTH = '200'; // the meaning list is this long
note('right', 'how the ferry crew ties up for the night');
note('near', 'mooring lines at dusk');
note('chance', 'ledger ledger ledger ledger');
note('rare', 'pelican count for the ledger');
for (let i = 0; i < 160; i++) note(`other-${i}`, i % 4 ? `entry ${i} of the harbour office` : `ledger entry ${i} of the harbour office`); // a common word: 42 notes hold it
const others = Array.from({ length: 160 }, (_, i) => `other-${i}`);
store.near = [['near', far(0.82)], ['right', far(0.8)], ...others.slice(0, 146).map((id, i): [string, number] => [id, far(0.5 - i * 0.001)]),
  ['chance', far(0.3)], ['rare', far(0.29)]];

test('the chance match stands at meaning place 148', () => {
  expect(store.near.findIndex(([id]) => id === 'chance')).toBe(148);
});

for (const [door, ask] of [['HTTP', http], ['MCP', mcp]] as const) {
  test(`${door}: one common word at meaning place 148 stays below the right note`, async () => {
    const hits = ids(await ask('pelican ledger'));
    expect(hits).toContain('right');
    expect(hits.indexOf('right')).toBeLessThan(hits.includes('chance') ? hits.indexOf('chance') : Infinity);
    expect(hits.slice(0, 2)).not.toContain('chance');
  });
}
