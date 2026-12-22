/**
 * #3436, paging when the first list is longer than a page's own pool (4 x limit): boosts and sorts inside that pool made
 * later pages repeat some notes and skip others. Page 1 stays what it was; all pages of one limit are one list cut up.
 */
import { expect, test } from 'bun:test';
import { SURFACES, control, hub, others, put, putAll, withoutWords } from '@tests/_support/thai-words-kit.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

const QUESTION = 'ล้างแอร์ห้องนอน';
putAll({
  ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`meaning${i}`, { text: `Cooling tip ${i}.`, tier: i % 3 ? 'learning' : 'principle', created: (i * 17) % 40, entities: i % 7 ? [] : [QUESTION] }])),
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`words${i}`, { text: `แอร์ ล้าง ${i}`, created: 100 + i }])),
  exact: `วันเสาร์${QUESTION}`,
  ...others(20),
});
control.hits = Array.from({ length: 40 }, (_, i): [string, number] => [`meaning${i}`, 0.7 - i * 0.004]);

for (const name of ['http', 'space', 'mcp'] as const) for (const sort of ['relevance', 'newest', 'tier']) for (const limit of [2, 3, 5]) {
  test(`${name}, sort=${sort}, limit ${limit}: page 1 as before, then every note once, the words last, one total`, async () => {
    const params = { sort, limit };
    const ids: string[] = [];
    for (let offset = 0; ; offset += limit) {
      const page = await SURFACES[name](QUESTION, { ...params, offset });
      if (offset === 0) expect(page.hits).toEqual((await withoutWords(() => SURFACES[name](QUESTION, params))).hits);
      expect(page.total).toBe(50);
      ids.push(...page.ids);
      if (page.ids.length < limit) break;
    }
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(50); // 40 by meaning, the exact note, 9 by words
    expect(ids.slice(41).every((id) => id.startsWith('words'))).toBe(true);
    // an offset that is no multiple of the limit cuts the same list
    expect((await SURFACES[name](QUESTION, { ...params, offset: 1 })).ids[0]).toBe(ids[1]);
  });
}

test('hub search in a named space appends that space\'s words, two notes of one file as its list shows them', async () => {
  for (const id of ['part1', 'part2']) put(id, { text: `ล้าง แอร์ ห้อง นอน ${id}`, file: 'manual' }, 'home');
  control.hits = [];
  const ids = (await runWithTenant('home', () => hub(`self:${QUESTION}`, 20))).self.map((hit) => hit.id);
  expect(ids[0]).toBe('home:exact');
  expect(ids).toEqual(expect.arrayContaining(['home:part1', 'home:part2', 'home:words0']));
  expect(ids.every((id) => id.startsWith('home:'))).toBe(true);
});
