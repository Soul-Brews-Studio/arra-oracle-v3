// The count over the Search page and the command palette (#3466): notes from matching parts, or just results.
import { expect, test } from 'bun:test';
import { countLabel } from '../countLabel';

test('more matching parts than notes: both numbers', () => {
  expect(countLabel({ total: 46, matched: 314 })).toBe('46 notes from 314 matching parts');
  expect(countLabel({ total: 1, matched: 3 })).toBe('1 note from 3 matching parts');
});

test('a plus where a count is "at least"', () => {
  expect(countLabel({ total: 200, matched: 10_000, matchedCapped: true })).toBe(`200 notes from ${(10_000).toLocaleString()}+ matching parts`);
  expect(countLabel({ total: 10_000, totalCapped: true })).toBe(`${(10_000).toLocaleString()}+ results`);
});

test('no matched, or not larger than total: results', () => {
  expect(countLabel({ total: 46 })).toBe('46 results');
  expect(countLabel({ total: 46, matched: 46 })).toBe('46 results');
  expect(countLabel({ total: 200, matched: 0 })).toBe('200 results'); // meaning search only
});
