/**
 * The invariant of #3436: on every surface, mode, sort, tier choice and fallback, the answer without the words (ids,
 * order, scores) is an exact first part of the answer with them, and what follows scores lower.
 */
import { beforeEach, expect, test } from 'bun:test';
import { SURFACES, control, hub, withoutWords } from '@tests/_support/thai-words-kit.ts';
import { HITS, ONE, THREE, TWO, fillVault } from './_vault.ts';

fillVault();
beforeEach(() => { control.fail = false; });
const LEGS = {
  hybrid: ['hybrid', true, false], 'hybrid, meaning finds nothing': ['hybrid', false, false], 'hybrid, meaning fails': ['hybrid', true, true],
  fts: ['fts', true, false], vector: ['vector', true, false], 'vector, meaning fails': ['vector', true, true],
} as const;

for (const [name, ask] of Object.entries(SURFACES)) for (const [leg, [mode, found, fail]] of Object.entries(LEGS)) {
  test(`${name}, ${leg}: the first list is unchanged in every sort and tier choice`, async () => {
    let added = 0;
    for (const question of [ONE, TWO, THREE]) for (const sort of ['relevance', 'tier', 'newest']) for (const tier of ['', 'principle', 'all', 'archive', 'superseded']) {
      control.hits = found ? HITS[question] : [];
      control.fail = fail;
      for (const page of [{ limit: 50 }, { limit: 5 }, { limit: 5, offset: 3 }]) {
        const params = { mode, sort, ...page, ...(tier ? { tier } : {}) };
        const before = await withoutWords(() => ask(question, params));
        const after = await ask(question, params);
        const label = `${question} ${JSON.stringify(params)}`;
        expect({ label, hits: after.hits.slice(0, before.hits.length) }).toEqual({ label, hits: before.hits });
        expect(new Set(after.ids).size).toBe(after.ids.length);
        const rest = after.hits.slice(before.hits.length);
        added += rest.length;
        if (before.hits.length) for (const hit of rest) expect(hit.score).toBeLessThan(Math.min(...before.hits.map((h) => h.score)));
      }
    }
    // A question asked by meaning alone gets no keyword search, so no words either.
    if (mode === 'vector' && !['private', 'all', ...(fail ? ['space'] : [])].includes(name)) expect(added).toBe(0);
    else expect(added).toBeGreaterThan(50);
  }, 60_000);
}

test('hub: the list of each source is unchanged and the words follow it', async () => {
  for (const question of [ONE, TWO, THREE]) for (const limit of [2, 10]) for (const scope of ['', 'self:', 'shared:']) {
    control.hits = HITS[question];
    const before = await withoutWords(() => hub(scope + question, limit));
    const after = await hub(scope + question, limit);
    for (const [source, hits] of Object.entries(before)) {
      expect(after[source].slice(0, hits.length)).toEqual(hits);
      expect(after[source].length).toBeLessThanOrEqual(limit);
    }
  }
  const demo = (await hub(`shared:${ONE}`))['hub:demo'].map((hit) => hit.id);
  expect(demo[0]).toBe('hub:demo:hold1');
  expect(demo).toContain('hub:demo:word-linked');
  expect(Object.keys(await hub(ONE))).toEqual(['self', 'hub:demo', 'hub:second', 'hub:wordsonly']);
});

/** The orders two reviews found broken, by name. */
const first = async (hits: Array<[string, number]>, name: keyof typeof SURFACES, question: string, params: Record<string, string | number>) => {
  control.hits = hits;
  return (await SURFACES[name](question, params)).ids.filter((id) => !id.startsWith('hub:'));
};
for (const name of ['http', 'space', 'mcp'] as const) {
  test(`${name}: a principle note and a linked note that hold only the words stay below both phrase holders`, async () => {
    const ids = await first([], name, ONE, { mode: 'fts', limit: 50 });
    expect(ids.slice(0, 2).toSorted()).toEqual(['hold1', 'hold2']);
    expect(ids).toContain('word-principle');
    expect(ids).toContain('word-linked');
    expect(ids).not.toContain('word-archived');
    expect(ids).not.toContain('word-old'); // shown as its successor
    expect(ids).toContain('word-new');
  });
  test(`${name}: sort=newest keeps the meaning hits first, then the twelve newer notes, newest first`, async () => {
    const ids = await first([['ans', 0.72], ['mid', 0.35]], name, TWO, { sort: 'newest', limit: 5 });
    expect(ids).toEqual(['mid', 'ans', 'newer11', 'newer10', 'newer9']);
  });
  test(`${name}: superseded in both directions`, async () => {
    const pump = await first(HITS[TWO], name, TWO, { limit: 20 });
    expect(pump.slice(0, 4)).toEqual(['ans', 'mid', 'far1', 'far2']);
    expect(pump).toContain('pump-new');
    expect((await first(HITS[THREE], name, THREE, {})).filter((id) => id === 'new-guide')).toHaveLength(1);
  });
}
