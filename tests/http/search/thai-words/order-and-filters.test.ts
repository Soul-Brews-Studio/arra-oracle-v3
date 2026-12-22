/** #3436: the appended part has a stable order of its own (rank, then id) and respects every filter of the request. */
import { beforeEach, expect, test } from 'bun:test';
import { SURFACES, control, others, put, putAll, rawHttp, sqlite } from '@tests/_support/thai-words-kit.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
const { handleAllSpacesSearch } = await import('@/routes/search/all-spaces.ts');

const QUESTION = 'ล้างแอร์ห้องนอน';
const WORDS = 'แอร์ ล้าง ห้อง';
const OURS = 'github.com/acme/garden';
putAll({
  exact: { text: 'วันเสาร์ล้างแอร์ห้องนอน', type: 'retro', project: OURS, concepts: ['home'], tier: 'principle' },
  // equal text, so equal rank; put in an order that is not the order of their ids
  ...Object.fromEntries(['w3', 'w1', 'w4', 'w2'].map((id) => [id, { text: WORDS, type: 'retro', project: OURS, concepts: ['home'], tier: 'principle', created: id === 'w4' ? 9 : 1 }])),
  'other-type': { text: WORDS, project: OURS, concepts: ['home'], tier: 'principle' },
  'other-org': { text: WORDS, type: 'retro', project: 'github.com/elsewhere/garden', concepts: ['home'], tier: 'principle' },
  'other-project': { text: WORDS, type: 'retro', project: 'github.com/acme/kitchen', concepts: ['home'], tier: 'principle' },
  'other-tag': { text: WORDS, type: 'retro', project: OURS, concepts: ['work'], tier: 'principle' },
  'other-tier': { text: WORDS, type: 'retro', project: OURS, concepts: ['home'] },
  'not-yet': { text: WORDS, type: 'retro', project: OURS, concepts: ['home'], tier: 'principle', validTime: Date.parse('2030-01-01') },
  // superseded by a note outside the filters: its successor must not come in through it
  'moved-on': { text: `${WORDS} เดิม`, type: 'retro', project: OURS, concepts: ['home'], tier: 'principle', supersededBy: 'successor', supersededAt: Date.parse('2027-01-01') },
  successor: { text: 'Moved on.', type: 'learning', project: 'github.com/elsewhere/attic', concepts: ['work'], validTime: Date.parse('2027-01-01') },
  ...others(20),
});
put('hub-note', { text: WORDS, origin: 'hub:demo' });
beforeEach(() => { control.hits = []; });

const FILTERS: Array<[filter: string, params: Record<string, string>, outside: string[]]> = [
  ['type', { type: 'retro' }, ['other-type', 'successor']],
  ['project', { project: OURS }, ['other-org', 'other-project', 'successor']],
  ['org', { org: 'acme' }, ['other-org', 'successor']],
  ['tag', { tag: 'home' }, ['other-tag', 'successor']],
  ['tier', { tier: 'principle' }, ['other-tier', 'successor']],
  ['asOf', { asOf: '2026-01-01' }, ['not-yet', 'successor']],
];
for (const [name, ask] of Object.entries(SURFACES)) {
  test(`${name}: equal ranks come by id, the same on every run`, async () => {
    for (let run = 0; run < 3; run++) {
      const { ids } = await ask(QUESTION, { mode: 'fts', type: 'retro', project: OURS, tag: 'home', tier: 'principle', asOf: '2026-01-01', limit: 50 });
      const equal = ids.filter((id) => /(^|:)w\d$/.test(id));
      expect(equal).toEqual(name === 'all' ? ['home:w1', 'home:w2', 'home:w3', 'home:w4', 'w1', 'w2', 'w3', 'w4'] : ['w1', 'w2', 'w3', 'w4']);
    }
    const newest = (await ask(QUESTION, { mode: 'fts', type: 'retro', project: OURS, sort: 'newest', limit: 50 })).ids.filter((id) => /^w\d$/.test(id));
    expect(newest).toEqual(['w4', 'w1', 'w2', 'w3']);
  });
  for (const [filter, params, outside] of FILTERS) test(`${name}: ${filter} holds for the appended notes`, async () => {
    const all = (await ask(QUESTION, { mode: 'fts', limit: 100 })).ids;
    const { ids } = await ask(QUESTION, { mode: 'fts', limit: 100, ...params });
    expect(ids).toEqual(expect.arrayContaining(['exact', 'w1', 'w2', 'w3', 'w4'].filter((id) => name !== 'all' || !id.includes(':'))));
    for (const id of outside) {
      if (id !== 'not-yet' || name !== 'mcp') expect(all.some((found) => found.endsWith(id))).toBe(true); // without the filter it is there
      expect(ids.some((found) => found.endsWith(id))).toBe(false);
    }
  });
}

test('space: no answer holds another space\'s note, and the private one is in no all-spaces answer', async () => {
  const idsOf = async (space?: string) => ((await rawHttp(QUESTION, { mode: 'fts', limit: 100 }, space)).results as Array<{ id: string }>).map((hit) => hit.id);
  expect((await idsOf()).filter((id) => id.includes(':'))).toEqual([]);
  expect((await idsOf('home')).filter((id) => !id.startsWith('home:'))).toEqual([]);
  expect((await idsOf('vaultx')).filter((id) => !id.startsWith('vaultx:'))).toEqual([]);
  const everywhere = await rawHttp(QUESTION, { mode: 'fts', limit: 100 }, '*');
  expect(everywhere.results.some((hit: { id: string }) => hit.id.startsWith('vaultx:'))).toBe(false);
  expect(everywhere.results.every((hit: { id: string; tenant?: string }) => hit.tenant === (hit.id.startsWith('home:') ? 'home' : 'default') || hit.id.endsWith('successor'))).toBe(true);
  expect(handleAllSpacesSearch(QUESTION, 'fts').total).toBe(2); // one exact note in each of the two readable spaces
});

test('space=hub:<name> and space=self hold for the appended notes', async () => {
  const idsOf = async (space: string) => (await SURFACES.http(QUESTION, { mode: 'fts', limit: 100, space })).ids;
  expect(await idsOf('hub:demo')).toEqual(['hub-note']);
  expect(await idsOf('self')).not.toContain('hub-note');
});

test('the word search reads FTS5\'s own rank order: no sort of every match in SQLite', () => {
  const seen: string[] = [];
  const real = sqlite.prepare.bind(sqlite);
  sqlite.prepare = ((sql: string) => { seen.push(sql); return real(sql); }) as typeof sqlite.prepare;
  return runWithTenant('home', () => SURFACES.space(QUESTION, { mode: 'fts' })).finally(() => { sqlite.prepare = real as typeof sqlite.prepare; }).then(() => {
    const sql = seen.find((text) => text.includes('d.origin, d.tenant_id, rank'))!;
    const plan = (real(`EXPLAIN QUERY PLAN ${sql}`).all() as Array<{ detail: string }>).map((row) => row.detail);
    expect(plan[0]).toMatch(/^SCAN f VIRTUAL TABLE INDEX 32:/);
    expect(plan.join('\n')).not.toContain('TEMP B-TREE');
  });
});
