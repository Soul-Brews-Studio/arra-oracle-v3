// An English question about a Thai note, with English notes beside it (#3521): the Thai note shares no word with the
// question, the English notes share its common words by chance. The meaning list has the Thai note first, and it stays first.
import { expect, test } from 'bun:test';
import { far, http, ids, mcp, note, store } from './_fixture.ts';

note('thai', 'วิธีสำรองข้อมูลความจำไว้ในดิสก์อีกลูกหนึ่งทุกคืน');
note('english-0', 'how to tune the engine of the boat');
note('english-1', 'how to read the tide table of the harbour');
note('english-2', 'the price of rope and how to store it');
note('english-3', 'a copy of the harbour rules');
note('english-4', 'the second disk of the office machine');
for (let i = 0; i < 6; i++) note(`english-more-${i}`, `how the crew of boat ${i} keeps the deck`);
store.near = [['thai', far(0.78)], ['english-4', far(0.55)], ['english-3', far(0.5)], ['english-0', far(0.45)], ['english-1', far(0.44)], ['english-2', far(0.43)]];

for (const [door, ask] of [['HTTP', http], ['MCP', mcp]] as const) {
  test(`${door}: the Thai note is first`, async () => {
    const hits = ids(await ask('how to keep a copy of the memory on a second disk'));
    expect(hits[0]).toBe('thai');
    expect(hits.length).toBeGreaterThan(4); // the English notes are found, below it
  });
}
