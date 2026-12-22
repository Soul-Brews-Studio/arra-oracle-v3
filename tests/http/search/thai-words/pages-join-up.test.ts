/**
 * #3436, paging: pages of any size are one big page cut up, also over the boundary where the first list ends and the
 * words-only notes begin; no note twice, none missing, and one total on every page.
 *
 * The first list's own pages are left as they are. GET /api/search sorts (newest, tier) and boosts inside a pool of 4 x
 * limit + offset rows, so with more hits than that its pages overlapped before the words came, and still do: the sorted
 * cases ask about FEW, whose first list fits the smallest pool.
 */
import { beforeEach, expect, test } from 'bun:test';
import { SURFACES, control, others, putAll, sqlite, withoutWords, type Note } from '@tests/_support/thai-words-kit.ts';

const QUESTION = 'ล้างแอร์ห้องนอน';
const FEW = 'ปลูกผักสวนครัว';
const long = 'แล้วก็ซื้อของเข้าบ้านอีกหลายอย่างตามรายการ ';
const many = (count: number, name: string, note: (i: number) => Note | string) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`${name}${i}`, note(i)]));
putAll({
  ...many(7, 'exact', (i) => ({ text: `จดไว้ว่าล้างแอร์ห้องนอน ${long.repeat(i + 1)}`, created: 10 + i })),
  // sorts above every other holder and is hidden: a small pool holds little else
  ...many(9, 'shelved', () => ({ text: 'ล้างแอร์ห้องนอน', tier: 'archive' })),
  later: { text: 'ล้างแอร์ห้องนอนปีหน้า', validTime: Date.parse('2030-01-01') },
  ...many(11, 'words', (i) => ({ text: `นอน ห้อง แอร์ ล้าง ${long.repeat(i % 4)}`, created: 50 - i })),
  ...many(12, 'meaning', (i) => ({ text: i % 4 ? `Cooling tip number ${i}.` : `Cooling tip, แอร์ ${i}`, created: 30 + i })),
  ...many(2, 'plot', (i) => ({ text: `เริ่มปลูกผักสวนครัว ${long.repeat(i + 1)}`, created: 5 + i, tier: i ? 'learning' : 'principle' })),
  ...many(13, 'leaf', (i) => ({ text: `ผัก ปลูก ${i % 5}`, created: 90 - (i % 4), tier: i % 3 ? 'learning' : 'principle' })),
  ...others(20),
});
const MEANING = Array.from({ length: 12 }, (_, i): [string, number] => [`meaning${i}`, 0.7 - i * 0.02]);
beforeEach(() => { control.hits = MEANING; });

const CASES: Array<[question: string, params: Record<string, string>]> = [
  [QUESTION, { mode: 'fts' }], [QUESTION, { mode: 'hybrid' }], [QUESTION, { mode: 'fts', tier: 'all' }],
  [QUESTION, { mode: 'fts', asOf: '2026-01-01' }], [QUESTION, { mode: 'hybrid', asOf: '2026-01-01' }],
  [FEW, { mode: 'fts' }], [FEW, { mode: 'fts', sort: 'newest' }], [FEW, { mode: 'fts', sort: 'tier' }], [FEW, { mode: 'fts', sort: 'newest', asOf: '2026-01-01' }],
];

for (const [name, ask] of Object.entries(SURFACES)) for (const [question, params] of CASES) {
  test(`${name} "${question}" ${JSON.stringify(params)}: pages of 1, 2, 3 and 5 are the big page cut up`, async () => {
    const whole = await ask(question, { ...params, limit: 100 });
    const base = await withoutWords(() => ask(question, { ...params, limit: 100 }));
    expect(whole.hits.slice(0, base.hits.length)).toEqual(base.hits);
    expect(whole.ids.length).toBeGreaterThan(base.ids.length + 9); // both parts are there, so some page crosses the boundary
    expect(whole.total).toBe(whole.ids.length); // the first list and what was appended, each note once
    for (const limit of [1, 2, 3, 5]) {
      const paged = [];
      for (let offset = 0; offset < whole.ids.length + limit; offset += limit) {
        const page = await ask(question, { ...params, limit, offset });
        expect({ limit, offset, total: page.total }).toEqual({ limit, offset, total: whole.total });
        paged.push(...page.hits);
      }
      expect(paged.map((hit) => hit.id)).toEqual(whole.ids);
      paged.forEach((hit, i) => expect(hit.score).toBeCloseTo(whole.hits[i].score, 6));
    }
  }, 60_000);
}

test('reading the whole list to find its end is not logged as a search and counts no use', async () => {
  const counts = () => ['search_log', 'document_access'].map((table) => (sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
  const run = async (words: boolean) => {
    const before = counts();
    const ask = () => SURFACES.http(QUESTION, { mode: 'hybrid', limit: 1 });
    control.asked = 0;
    await (words ? ask() : withoutWords(ask));
    return { rows: counts().map((n, i) => n - before[i]), asked: control.asked };
  };
  expect(await run(false)).toEqual({ rows: [1, 4], asked: 1 });
  expect(await run(true)).toEqual({ rows: [1, 4], asked: 2 }); // one more meaning search, no more rows
});
