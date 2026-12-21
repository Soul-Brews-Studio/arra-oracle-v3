// searchHitsToFiles turns a score into confidence: >= 0.7 high, >= 0.4 medium, else low; no number -> none.
import { expect, test } from 'bun:test';
import { searchHitsToFiles } from '@/trace/from-search.ts';
import { hit } from './_hits.ts';

test('score bands and non-numbers', () => {
  const scores: unknown[] = [0.7, 0.69, 0.4, 0.39, 0, '0.9', NaN, undefined];
  const files = searchHitsToFiles(scores.map((score, i) => hit(`d${i}`, { score })));
  expect(files.map((file) => file.confidence)).toEqual(['high', 'medium', 'medium', 'low', 'low', undefined, undefined, undefined]);
});
