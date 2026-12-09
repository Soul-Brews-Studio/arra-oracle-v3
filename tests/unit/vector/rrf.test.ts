import { expect, test } from 'bun:test';
import { fuseByRank, RRF_K } from '@/vector/rrf.ts';

const hit = (id: string, score: number) => ({ id, score });

test('fused order follows ranks, not raw scores of collections on different scales', () => {
  const big = { key: 'big', results: [hit('x', 0.99), hit('y', 0.98), hit('z', 0.97)] };
  const small = { key: 'small', results: [hit('p', 0.0031), hit('q', 0.0029), hit('r', 0.0001)] };
  const fused = fuseByRank([big, small]);

  // raw scores would put every `big` doc above every `small` one; ranks interleave them
  expect(fused.map((r) => r.id)).toEqual(['x', 'p', 'y', 'q', 'z', 'r']);
});

test('a document found by two models outranks one found by one at the same rank', () => {
  const fused = fuseByRank([
    { key: 'a', results: [hit('solo-a', 0.9), hit('both', 0.8)] },
    { key: 'b', results: [hit('solo-b', 0.5), hit('both', 0.4)] },
  ]);
  // solo-a and solo-b are rank 1 in one model each; `both` is rank 2 in two: 2/62 > 1/61
  expect(fused[0].id).toBe('both');
  expect(fused[0].models).toEqual(['a', 'b']);
  expect(fused[0].ranks).toEqual({ a: 2, b: 2 });
  expect(fused[0].rrf_score).toBeCloseTo(2 / (RRF_K + 2), 10);
});

test('score is the RRF sum with k = 60, normalised so first in every model is 1', () => {
  const fused = fuseByRank([
    { key: 'a', results: [hit('top', 0.1), hit('second', 0.1)] },
    { key: 'b', results: [hit('top', 0.7)] },
  ]);
  expect(fused[0].score).toBeCloseTo(1, 10);
  expect(fused[1].id).toBe('second');
  expect(fused[1].rrf_score).toBeCloseTo(1 / 62, 10);
  expect(fused[1].score).toBeCloseTo((1 / 62) / (2 / 61), 10);
});

test('ties go to the earlier (primary) collection and a lone list keeps its order', () => {
  const tie = fuseByRank([{ key: 'primary', results: [hit('p1', 1)] }, { key: 'other', results: [hit('o1', 1)] }]);
  expect(tie.map((r) => r.id)).toEqual(['p1', 'o1']);
  expect(tie[0].model).toBe('primary');

  const lone = fuseByRank([{ key: 'only', results: [hit('1', 0.1), hit('2', 0.9), hit('3', 0.5)] }]);
  expect(lone.map((r) => r.id)).toEqual(['1', '2', '3']);
  expect(fuseByRank([])).toEqual([]);
});

test('the hit text and model come from the collection that ranked it best', () => {
  const fused = fuseByRank([
    { key: 'a', results: [{ id: 'other', content: 'a-other' }, { id: 'doc', content: 'from a' }] },
    { key: 'b', results: [{ id: 'doc', content: 'from b' }] },
  ] as Array<{ key: string; results: Array<{ id: string; content: string }> }>);
  const doc = fused.find((r) => r.id === 'doc')!;
  expect(doc.content).toBe('from b');
  expect(doc.model).toBe('b');
  expect(doc.models).toEqual(['b', 'a']);
});
