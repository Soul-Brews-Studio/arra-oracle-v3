// Two notes that both lists hold high up: the old sum was cut at 1, both scored 1 and the keyword list's order won. Now the
// sum is not cut: the note with the larger sum is first, and the two scores differ and stay under 1 (#3521).
import { expect, test } from 'bun:test';
import { far, http, ids, mcp, note, store } from './_fixture.ts';

note('nearest', 'gantry crane inspection, yearly');
note('wordier', 'gantry gantry crane crane inspection inspection');
for (let i = 0; i < 4; i++) note(`between-${i}`, `harbour ledger page ${i}`);
for (let i = 0; i < 20; i++) note(`filler-${i}`, `tide table ${i}`);
store.near = [['nearest', far(0.99)], ...Array.from({ length: 4 }, (_, i): [string, number] => [`between-${i}`, far(0.7 - i * 0.01)]), ['wordier', far(0.6)]];

for (const [door, ask] of [['HTTP', http], ['MCP', mcp]] as const) {
  test(`${door}: two sums above 1 keep their order and their scores differ`, async () => {
    const hits = await ask('gantry crane inspection');
    expect(ids(hits).slice(0, 2)).toEqual(['nearest', 'wordier']);
    const [first, second] = hits.map((hit) => hit.score);
    expect(second).toBeGreaterThan(0.5); // a sum above 1: the score is half the sum
    expect(first).toBeGreaterThan(second!);
    expect(first).toBeLessThan(1);
  });
}
