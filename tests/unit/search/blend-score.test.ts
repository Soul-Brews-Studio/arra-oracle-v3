// The numbers of the one blend (src/search/blend.ts, #3521): what a score says, what two lists give, what one list alone gives.
import { expect, test } from 'bun:test';
import { HIGHEST, blend, scoreOf } from '@/search/blend.ts';

test('a score is half the sum up to 0.9; above that, where a pointer hit is added, it still rises and ends at 1', () => {
  for (const half of [0, 0.1, 0.4675, 0.53, 0.75, 0.9]) expect(scoreOf(half)).toBe(half);
  expect(scoreOf(1)).toBeCloseTo(0.9 + 0.1 * (0.1 / 0.45), 12);
  expect(scoreOf(HIGHEST)).toBeCloseTo(1, 12);
  expect([scoreOf(-1), scoreOf(9)]).toEqual([0, scoreOf(HIGHEST)]);
  for (let step = 1; step <= 270; step++) expect(scoreOf(step * 0.005)).toBeGreaterThan(scoreOf((step - 1) * 0.005));
});

const scores = (rows: Array<{ id: string; score: number }>) => rows.map((row) => [row.id, Number(row.score.toFixed(6))]);

test('two lists: each part is the list\'s score and its place, the keyword part times the share', () => {
  const rows = blend([{ id: 'both', score: 0.8 }, { id: 'word', score: 0.6 }], [{ id: 'near', score: 0.9 }, { id: 'both', score: 0.7 }], () => 0.5);
  expect(scores(rows)).toEqual([
    ['both', 0.53],     // half of (0.7 x 0.8 + 0.3) x 0.5 + 0.65 x 0.7 + 0.35 / 2
    ['near', 0.4675],   // half of 0.65 x 0.9 + 0.35
    ['word', 0.1425],   // half of (0.7 x 0.6 + 0.3 / 2) x 0.5
  ]);
});

test('one list alone: the same parts with share 1, so its two best notes stand as far apart as in a blend', () => {
  const share = () => { throw new Error('with one list nothing is asked about the share'); };
  expect(scores(blend([{ id: 'a', score: 0.8 }, { id: 'b', score: 0.79 }], [], share))).toEqual([['a', 0.43], ['b', 0.3515]]);
  expect(scores(blend([{ id: 'a', score: 0.8, place: 4 }], [], share))).toEqual([['a', 0.31]]); // a later page: the place in the whole list
  expect(scores(blend([], [{ id: 'a', score: 0.55 }, { id: 'b', score: 0.54 }], share))).toEqual([['a', 0.35375], ['b', 0.263]]);
});
