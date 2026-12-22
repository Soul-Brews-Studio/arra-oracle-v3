/**
 * #3455: the English word of a mixed question matches more notes than the widest pool (200) holds. They are in the total
 * already, so the ones that also hold a Thai word are not appended and counted a second time.
 */
import { expect, test } from 'bun:test';
import { SURFACES, control, others, putAll, withoutWords } from '@tests/_support/thai-words-kit.ts';

const QUESTION = 'filter ล้างแอร์ห้องนอน';
control.hits = [];
putAll({
  ...Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`english${i}`, `filter ${i}`])),
  // long, so the weakest matches of "filter" and past the pool; full of the Thai words, so the best matches of those
  ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`both${i}`, `filter ${i} ${'แอร์ ล้าง นอน ห้อง '.repeat(12)}`])),
  words1: 'แอร์ ล้าง ห้อง', words2: 'ห้องนอน แอร์',
  ...others(20),
});

for (const name of ['http', 'space', 'private'] as const) test(`${name}: total is the first search's total plus the notes only the words find`, async () => {
  const before = await withoutWords(() => SURFACES[name](QUESTION, { mode: 'fts', limit: 100 }));
  expect(before.total).toBe(230);
  for (const offset of [0, 100, 200]) expect((await SURFACES[name](QUESTION, { mode: 'fts', limit: 100, offset })).total).toBe(232);
  expect((await SURFACES[name](QUESTION, { mode: 'fts', limit: 100, offset: 200 })).ids.toSorted()).toEqual(['words1', 'words2']);
});
