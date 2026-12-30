/**
 * #3455: a question that mixes Thai with English, a number or a second Thai run. The answer of the search without the
 * words is, field for field, the first part of the answer with them; the notes only the words find follow it.
 */
import { beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { SURFACES, control, hub, others, put, putAll, rawHttp, rawMcp, withoutWords, type Note, type Params } from '@tests/_support/thai-words-kit.ts';

const QUESTIONS = ['ล้างแอร์ห้องนอน filter 25', 'filter ล้างแอร์ห้องนอน เปลี่ยนไส้กรอง', 'filter25ล้างแอร์ห้องนอน'];
const WHO = { saidBy: 'Ada', saidAt: '2026-05-05', room: 'garden' };
const OK: Note = { text: 'แอร์ ล้าง ห้อง', type: 'retro', project: 'github.com/acme/garden', concepts: ['home'], tier: 'principle', ...WHO };
putAll({
  ...Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`english${i}`, { text: `Order a filter, note ${i}. ${'More about it. '.repeat(i)}`, tier: i % 3 ? 'learning' : 'principle', created: (i * 5) % 14 }])),
  both: 'filter ของแอร์ ล้างทุกเดือน', // the first search finds it by its English word: it is not appended again
  exact: 'วันเสาร์ล้างแอร์ห้องนอน',
  ...Object.fromEntries(['w3', 'w1', 'w2'].map((id) => [id, OK])),
  'other-type': { ...OK, type: 'learning' }, 'other-project': { ...OK, project: 'github.com/acme/kitchen' }, 'other-org': { ...OK, project: 'github.com/else/garden' },
  'other-tag': { ...OK, concepts: ['work'] }, 'other-tier': { ...OK, tier: 'learning' }, 'not-yet': { ...OK, validTime: Date.parse('2030-01-01') },
  'other-person': { ...OK, saidBy: 'Bo' }, 'other-room': { ...OK, room: 'shed' }, 'said-early': { ...OK, saidAt: '2026-05-03' }, 'said-late': { ...OK, saidAt: '2026-05-08' },
  shelved: { ...OK, tier: 'archive' },
  ...others(20),
});
put('hub-note', { text: 'แอร์ ล้าง ห้อง', origin: 'hub:demo' });
beforeEach(() => { control.hits = [['english3', 0.7], ['other4', 0.5], ['w2', 0.4]]; control.fail = false; });

const RAW: Record<string, (question: string, params: Params) => Promise<any>> = {
  http: (q, p) => rawHttp(q, p), space: (q, p) => rawHttp(q, p, 'home'), private: (q, p) => rawHttp(q, p, 'vaultx'), all: (q, p) => rawHttp(q, p, '*'), mcp: rawMcp,
  'mcp private': (q, p) => runWithTenant('vaultx', () => rawMcp(q, p)),
};
/** Everything but what appended notes must change: the rows after the first list, the totals and the counts per source. */
const rest = ({ results: _results, total: _total, metadata, ...body }: any) => ({ ...body, metadata: { ...metadata, searchTime: 0, total: 0, sources: 0 } });

for (const [name, ask] of Object.entries(RAW)) for (const mode of ['hybrid', 'fts', 'vector']) {
  test(`${name}, ${mode}: the first list is unchanged, row for row, in every sort and tier choice`, async () => {
    let added = 0;
    for (const question of QUESTIONS) for (const sort of ['relevance', 'newest', 'tier']) for (const tier of ['', 'principle', 'all', 'superseded']) for (const limit of [5, 50]) {
      const params: Params = { mode, sort, limit, ...(tier ? { tier } : {}) };
      const before = await withoutWords(() => ask(question, params));
      const after = await ask(question, params);
      expect(after.results.slice(0, before.results.length)).toEqual(before.results);
      expect(rest(after)).toEqual(rest(before));
      const lowest = Math.min(...before.results.map((hit: any) => hit.score));
      for (const hit of after.results.slice(before.results.length)) { added++; expect(hit.score).toBeLessThan(lowest); }
    }
    if (mode === 'vector' && !name.includes('private') && name !== 'all') expect(added).toBe(0);
    else expect(added).toBeGreaterThan(20);
  });
}

for (const [name, ask] of Object.entries(SURFACES)) for (const params of [{ mode: 'fts' }, { mode: 'hybrid' }, { mode: 'fts', sort: 'newest' }]) {
  test(`${name} ${JSON.stringify(params)}: a walk gives every note once, the words last, one total`, async () => {
    for (const question of QUESTIONS) for (const limit of [2, 5]) {
      const ids: string[] = []; const totals = new Set<number>();
      for (let offset = 0; ; offset += limit) {
        const page = await ask(question, { ...params, limit, offset });
        ids.push(...page.ids); totals.add(page.total);
        if (page.ids.length < limit) break;
      }
      expect(new Set(ids).size).toBe(ids.length);
      expect([...totals]).toEqual([ids.length]);
      expect(ids.filter((id) => /(^|:)both$/.test(id))).toHaveLength(name === 'all' ? 2 : 1);
      expect(ids.findIndex((id) => /(^|:)w1$/.test(id))).toBeGreaterThan(ids.findLastIndex((id) => id.includes('english')));
    }
  });
}

const FILTERS: Record<string, [Params, string]> = {
  type: [{ type: 'retro' }, 'other-type'], project: [{ project: 'github.com/acme/garden' }, 'other-project'], org: [{ org: 'acme' }, 'other-org'], tag: [{ tag: 'home' }, 'other-tag'],
  tier: [{ tier: 'principle' }, 'other-tier'], asOf: [{ asOf: '2026-01-01' }, 'not-yet'], said_by: [{ said_by: 'Ada' }, 'other-person'], room: [{ room: 'garden' }, 'other-room'],
  said_after: [{ said_after: '2026-05-04' }, 'said-early'], said_before: [{ said_before: '2026-05-06' }, 'said-late'],
};
for (const [filter, [params, outside]] of Object.entries(FILTERS)) test(`${filter} holds for the appended notes on every surface`, async () => {
  for (const ask of Object.values(SURFACES)) {
    const { ids } = await ask(QUESTIONS[0], { mode: 'fts', limit: 100, ...params });
    expect(ids).toEqual(expect.arrayContaining(['w1', 'w2', 'w3']));
    expect(ids.some((id) => id.endsWith(outside) || id.endsWith('shelved'))).toBe(false);
  }
});

test('hub: the list of each source is unchanged and the words follow it', async () => {
  for (const question of QUESTIONS) for (const limit of [3, 40]) {
    const before = await withoutWords(() => hub(question, limit));
    const after = await hub(question, limit);
    for (const [source, hits] of Object.entries(before)) expect(after[source].slice(0, hits.length)).toEqual(hits);
    expect(after['hub:demo'].map((hit) => hit.id)).toEqual(['hub-note']);
    if (limit === 40) expect(after.self.map((hit) => hit.id)).toContain('w1');
  }
});
