/** #3436: what runs after the hybrid fusion (entity links, entity search, reranker) does not lift a words-only hit. */
import { afterEach, expect, spyOn, test } from 'bun:test';
import { SURFACES, control, putBoth } from './_thai-hybrid-fixture.ts';
const { sqlite } = await import('@/db/index.ts');
const { carryPhraseMark, markPhrase } = await import('@/search/thai-word-hits.ts');
const { replaceEntityLinks, rerankByEntityLinks } = await import('@/search/entity-ranking.ts');
const { applyEntityLinkBoost } = await import('@/tools/search/entities.ts');
const { combineResults } = await import('@/tools/search/helpers.ts');

const QUESTION = 'เครื่องเตือนควันดังต้องเปลี่ยนอะไร';
putBoth({ battery: 'A smoke detector needs a new battery.', leaf: 'Dry leaves on the porch.', filler: 'ต้องเปลี่ยนอะไร' });
const mcp = SURFACES.find(([name]) => name === 'mcp')![1];
const note = (id: string) => ({ id, type: 'learning', content: id, source_file: `${id}.md`, concepts: [] as string[] });
const wordRow = markPhrase({ id: 'filler' }, null);
const fused = () => combineResults(
  [{ ...note('filler'), score: 0.9, source: 'fts', ...carryPhraseMark(wordRow, Math.abs) }],
  [{ ...note('battery'), score: 0.2, distance: 1.6, model: 'm', source: 'vector' }]);

const saved = process.env.ORACLE_RERANKER_URL;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_RERANKER_URL; else process.env.ORACLE_RERANKER_URL = saved; });

test('an entity link of the words-only note adds nothing', () => {
  replaceEntityLinks(sqlite, { documentId: 'filler', content: 'Alpha Project', concepts: [] });
  expect(rerankByEntityLinks(sqlite, [{ id: 'filler', score: 0.1 }], 'Alpha Project')[0].score).toBeGreaterThan(0.1); // the link works
  expect(rerankByEntityLinks(sqlite, fused(), 'Alpha Project').map((hit) => hit.id)).toEqual(['battery', 'filler']);
});

test('an entity search hit on the words-only note adds nothing', () => {
  const { results, boosted } = applyEntityLinkBoost(fused(), [{ sourceDocId: 'filler', entity: 'Alpha', score: 1 }]);
  expect(results.map((hit) => hit.id)).toEqual(['battery', 'filler']);
  expect(boosted).toBe(0);
});

test('the reranker orders the meaning hits; the words-only note is not sent and stays last', async () => {
  process.env.ORACLE_RERANKER_URL = 'http://reranker.invalid';
  control.hits = [['battery', 0.7], ['leaf', 0.3]];
  let sent: string[] = [];
  const fetched = spyOn(globalThis, 'fetch').mockImplementation((async (_url: unknown, init: RequestInit) => {
    sent = (JSON.parse(String(init.body)) as { candidates: string[] }).candidates;
    return Response.json({ model: 'fake', results: sent.map((document, index) => ({ index, score: index, document })).reverse() });
  }) as never);
  try {
    expect((await mcp(QUESTION)).map((hit) => hit.id)).toEqual(['leaf', 'battery', 'filler']);
    expect(sent).toEqual(['text of battery', 'text of leaf']);
  } finally { fetched.mockRestore(); }
});

test('the marks never reach an answer', async () => {
  control.hits = [];
  for (const [, ask] of SURFACES) for (const hit of await ask(QUESTION, 'fts')) expect(Object.keys(hit).join()).not.toMatch(/phrase|below/i);
});
