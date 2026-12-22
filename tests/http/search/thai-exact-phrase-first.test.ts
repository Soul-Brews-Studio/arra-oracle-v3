/**
 * #3436: a question that is one Thai run puts the note holding it word for word first, scored highest. bm25 alone does
 * not do it: the short note that only holds the words outscores the long note that holds the phrase.
 */
import { expect, test } from 'bun:test';
import { SPACE, SURFACES, putBoth, sqlite } from '@tests/_support/thai-search-kit.ts';
const { handleAllSpacesSearch } = await import('@/routes/search/all-spaces.ts');
const { soleThaiPhrase } = await import('@/search/fts-text.ts');
const { normalizeFtsScore } = await import('@/tools/search/helpers.ts');
const { buildFtsQuery, combineSearchResults, handleSearch } = await import('@/server/handlers.ts');

const QUESTION = 'ล้างแอร์ห้องนอน';
putBoth({
  scattered: 'นอน ห้อง แอร์ ล้าง',
  exact: `จดไว้ว่าล้างแอร์ห้องนอนเมื่อวันเสาร์ ${'แล้วก็ซื้อของเข้าบ้านอีกหลายอย่างตามรายการ '.repeat(10)}`,
  ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`other${i}`, `บันทึกเรื่องสวนครัวลำดับ ${i}`])),
});

test('bm25 alone puts the scattered note first, so the fixture tests something', () => {
  const rows = sqlite.prepare('SELECT id FROM oracle_fts WHERE oracle_fts MATCH ? ORDER BY rank').all(buildFtsQuery(QUESTION)) as Array<{ id: string }>;
  expect(rows[0].id).toContain('scattered');
});

for (const [name, ask] of SURFACES) test(`${name}: the exact phrase is first and scored highest`, async () => {
  const { ids, hits, total } = await ask(QUESTION);
  expect(ids).toEqual(['exact', 'scattered']);
  expect(hits[0].score).toBeGreaterThan(hits[1].score);
  expect(total).toBe(2);
});

test('a hybrid merge scores it by the phrase alone, as before the words were searched, and keeps the scattered note last', async () => {
  const found = (await handleSearch(QUESTION, 'all', 10, 0, 'fts')).results;
  const { rank } = sqlite.prepare("SELECT rank FROM oracle_fts WHERE oracle_fts MATCH ? AND id = 'exact'").get(soleThaiPhrase(QUESTION)) as { rank: number };
  const { id, type, content, source_file, concepts } = found[0];
  const phraseOnly = [{ id, type, content, source_file, concepts, source: 'fts' as const, score: normalizeFtsScore(rank) }];
  for (const similarity of [0.05, 0.6]) {
    const vector = ['other1', 'other2'].map((other) => ({ ...phraseOnly[0], id: other, source: 'vector' as const, score: similarity }));
    const order = (hits: Array<{ id: string; score?: number }>) => hits.map((hit) => [hit.id, hit.score]);
    const merged = combineSearchResults(found, vector);
    expect(order(merged.slice(0, 3))).toEqual(order(combineSearchResults(phraseOnly, vector)));
    expect(merged.map((hit) => hit.id)).toHaveLength(4);
    expect(merged[3].id).toBe('scattered');
  }
});

test('an all-spaces search finds both notes of every space; its order is bm25 alone', () => {
  const ids = handleAllSpacesSearch(QUESTION, 'fts').results.map((hit) => hit.id).sort();
  expect(ids).toEqual(['exact', `${SPACE}:exact`, `${SPACE}:scattered`, 'scattered'].sort());
});
