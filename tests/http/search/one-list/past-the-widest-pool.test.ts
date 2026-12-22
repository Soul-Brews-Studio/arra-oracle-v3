/**
 * #3466: more matches than the widest pool (200 rows). One space ends its pages there and still counts them all; all spaces
 * goes on, block by block. Every fifth note is boosted, every seventh hidden.
 */
import { expect, test } from 'bun:test';
import { SURFACES, control, put, type Params } from '@tests/_support/thai-words-kit.ts';

control.hits = [];
for (const space of ['default', 'home']) for (let i = 0; i < 260; i++) {
  put(`n${i}`, { text: `lantern ${i} ${'word '.repeat(i % 40)}`, tier: i % 7 === 0 ? 'archive' : i % 5 ? 'learning' : 'principle', created: 1000 + ((i * 31) % 260) }, space);
}
async function walk(name: keyof typeof SURFACES, params: Params, limit: number) {
  const ids: string[] = []; const totals = new Set<number>();
  for (let offset = 0; ; offset += limit) {
    const page = await SURFACES[name]('lantern', { mode: 'fts', limit, offset, ...params });
    totals.add(page.total); ids.push(...page.ids);
    if (page.ids.length < limit) return { ids, totals: [...totals] };
  }
}

for (const sort of ['relevance', 'newest', 'tier']) for (const limit of [10, 33]) {
  test(`all spaces, sort=${sort}, limit ${limit}: the pages go on to the last visible note, each one once`, async () => {
    const { ids, totals } = await walk('all', { sort }, limit);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(2 * (260 - 38)); // 38 of 260 are archived
    expect(totals).toHaveLength(1);
  });
  test(`one space, sort=${sort}, limit ${limit}: the pages hold the visible notes of the best 200, each one once`, async () => {
    const { ids, totals } = await walk('http', { sort }, limit);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(160);
    expect(ids.length).toBeLessThan(200);
    expect(totals).toHaveLength(1);
    expect(totals[0]).toBeGreaterThan(ids.length); // the matches past the pool are counted
  });
}
