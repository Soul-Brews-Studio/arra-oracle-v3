/** B4: the linear merge gives what `[...new Set(a.concat(b))].sort()` gave, including for a stored list that is not ascending. */
import { expect, test } from 'bun:test';
import { mergeSortedIds } from '@/search/pointer-run.ts';

const reference = (a: string[], b: string[]) => [...new Set([...a, ...b])].sort();

test('two ascending lists merge to the sorted union, once each', () => {
  const a = ['a1', 'b2', 'c3', 'ψ1'];
  const b = ['a1', 'a2', 'c3', 'c4', 'ψ0', 'ψ2'];
  expect(mergeSortedIds(a, b)).toEqual(reference(a, b));
  expect(mergeSortedIds([], b)).toEqual(b);
  expect(mergeSortedIds(a, [])).toEqual(a);
});

test('a stored list that is not strictly ascending (a hand edit) still comes out sorted and unique', () => {
  const stored = ['c', 'a', 'a', 'b'];
  expect(mergeSortedIds(stored, ['b', 'd'])).toEqual(['a', 'b', 'c', 'd']);
});
