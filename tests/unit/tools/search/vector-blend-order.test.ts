/** #3183: the closest vector hit must rank first in the hybrid blend, not last. */
import { expect, test } from 'bun:test';
import { combineResults } from '@/tools/search/helpers.ts';
import { vectorScoresForBlend } from '@/tools/search/vector-blend.ts';
import type { VectorResult } from '@/tools/search/types.ts';

const hit = (id: string, score: number) => ({ id, type: 'learning', content: id, source_file: `${id}.md`, concepts: [], score, distance: 1 - score, model: 'bge-m3', source: 'vector' }) as VectorResult;

test('similarity passes through unchanged, kept inside 0..1', () => {
  expect(vectorScoresForBlend([hit('a', 0.92), hit('b', 0), hit('c', 1.4), hit('d', -0.2)]).map((r) => r.score)).toEqual([0.92, 0, 1, 0]);
});

test('in a vector-only blend the nearest hit (similarity 0.95) ranks above a far one (0.10)', () => {
  const combined = combineResults([], vectorScoresForBlend([hit('far', 0.1), hit('near', 0.95)]), 0.5, 0.5);
  expect(combined[0].id).toBe('near');
  expect(combined[combined.length - 1].id).toBe('far');
});
