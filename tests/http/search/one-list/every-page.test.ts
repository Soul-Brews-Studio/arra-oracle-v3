/**
 * #3466: a search is one ordered list and its pages are slices of it. The notes: 30 found by meaning with falling scores,
 * every third one boosted, some linked to the question, hidden or superseded, and enough keyword matches to cut the pool.
 */
import { beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { SURFACES, control, mcp, others, putAll, sqlite, type Note, type Params } from '@tests/_support/thai-words-kit.ts';

const QUESTION = 'keep room fresh';
const created = (i: number) => 1000 + ((i * 17) % 71);
putAll({
  ...Object.fromEntries(Array.from({ length: 30 }, (_, i): [string, Note] => [`tip${i}`, {
    text: `Cooling tip ${i}.`, tier: i % 3 ? 'learning' : 'principle', created: created(i), entities: i % 8 ? [] : ['fresh'],
    ...(i === 7 ? { supersededBy: 'tip20', supersededAt: 9 } : {}),
  }])),
  ...Object.fromEntries(Array.from({ length: 41 }, (_, i): [string, Note] => [`word${i}`, {
    text: `A fresh note ${i}. ${'Something else. '.repeat(i % 7)}`, tier: ['learning', 'principle', 'archive', 'retro'][i % 4], created: created(30 + i), entities: i % 9 ? [] : ['fresh'],
  }])),
  ...others(20),
});
beforeEach(() => { control.fail = false; control.hits = Array.from({ length: 30 }, (_, i) => [`tip${i}`, 0.8 - i * 0.01]); });

const surfaces = { ...SURFACES, 'mcp private': ((q, p) => runWithTenant('vaultx', () => mcp(q, p))) as typeof mcp };
const row = sqlite.prepare('SELECT created_at, tier FROM oracle_documents WHERE id = ?');
const placed = (name: string, id: string) => row.get((name === 'space' ? 'home:' : name === 'private' ? 'vaultx:' : '') + id) as { created_at: number; tier: string };

for (const [name, ask] of Object.entries(surfaces)) for (const mode of ['hybrid', 'fts']) for (const sort of ['relevance', 'newest', 'tier']) {
  test(`${name}, ${mode}, sort=${sort}: pages of 1, 2, 3, 5 and 10 hold every note once, with one total`, async () => {
    const params: Params = { mode, sort };
    const whole = await ask(QUESTION, { ...params, limit: 100 });
    expect(whole.total).toBe(whole.ids.length);
    expect(whole.ids.length).toBeGreaterThan(30);
    expect(whole.ids.some((id) => ['word2', 'tip7'].includes(id))).toBe(false); // archived; superseded
    for (const limit of [1, 2, 3, 5, 10]) {
      const ids: string[] = [];
      for (let offset = 0; offset < whole.ids.length + limit; offset += limit) {
        const page = await ask(QUESTION, { ...params, limit, offset });
        expect({ limit, offset, total: page.total }).toEqual({ limit, offset, total: whole.total });
        expect(page.ids).toHaveLength(Math.max(0, Math.min(limit, whole.ids.length - offset))); // no short page before the end
        ids.push(...page.ids);
      }
      expect(ids.toSorted()).toEqual(whole.ids.toSorted());
      if (sort !== 'relevance') expect(ids).toEqual(whole.ids); // a sorted list is the same at every limit
      expect((await ask(QUESTION, { ...params, limit, offset: 4 })).ids).toEqual(ids.slice(4, 4 + limit)); // any offset cuts the same list
    }
    if (sort === 'newest' && name !== 'mcp private') {
      const times = whole.ids.map((id) => placed(name, id).created_at);
      expect(times).toEqual(times.toSorted((a, b) => b - a));
    }
    if (sort === 'tier' && name !== 'mcp private') {
      const runs = whole.ids.map((id) => placed(name, id).tier).filter((tier, i, all) => tier !== all[i - 1]);
      expect(new Set(runs).size).toBe(runs.length); // each tier is one run
    }
  });
}

test('sort=newest: page 1 holds the newest notes of the whole answer, also the ones that match worst', async () => {
  const newest = (await SURFACES.http(QUESTION, { sort: 'newest', limit: 100 })).ids.slice(0, 3);
  expect((await SURFACES.http(QUESTION, { sort: 'newest', limit: 3 })).ids).toEqual(newest);
  expect((await SURFACES.http(QUESTION, { limit: 12 })).ids).not.toEqual(expect.arrayContaining(newest)); // not among the best twelve
});

test('one search asks the vector store once, at any page and sort, and is logged once', async () => {
  const logged = () => (sqlite.prepare('SELECT COUNT(*) AS n FROM search_log').get() as { n: number }).n;
  for (const name of ['http', 'space'] as const) for (const params of [{ limit: 5 }, { limit: 5, offset: 10 }, { limit: 5, sort: 'newest' }] as Params[]) {
    const before = logged();
    control.asked = 0;
    await SURFACES[name](QUESTION, { mode: 'hybrid', ...params });
    expect({ asked: control.asked, logged: logged() - before }).toEqual({ asked: 1, logged: 1 });
  }
});

test('a store that fails is asked once too, and every page is the keyword answer', async () => {
  control.fail = true; control.asked = 0;
  const { ids } = await SURFACES.http(QUESTION, { limit: 5, offset: 5 });
  expect(control.asked).toBe(1);
  expect(ids.every((id) => id.startsWith('word'))).toBe(true);
});
