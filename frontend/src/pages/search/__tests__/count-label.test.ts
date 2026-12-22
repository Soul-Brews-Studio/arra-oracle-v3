// The count over the Search page and the command palette (#3466): results and matching parts, or just results.
import { expect, test } from 'bun:test';
import { countLabel } from '../countLabel';

test('more matching parts than results: both numbers, not said to be the same notes', () => {
  expect(countLabel({ total: 36, matched: 300 })).toBe('36 results · 300 matching parts');
  expect(countLabel({ total: 1, matched: 3 })).toBe('1 result · 3 matching parts');
  expect(countLabel({ total: 0, matched: 1 })).toBe('0 results · 1 matching part');
});

test('a plus where a count is "at least"', () => {
  expect(countLabel({ total: 200, matched: 10_000, matchedCapped: true })).toBe(`200 results · ${(10_000).toLocaleString()}+ matching parts`);
  expect(countLabel({ total: 10_000, totalCapped: true })).toBe(`${(10_000).toLocaleString()}+ results`);
});

test('no matched, or not larger than total: results', () => {
  expect(countLabel({ total: 46 })).toBe('46 results');
  expect(countLabel({ total: 1 })).toBe('1 result');
  expect(countLabel({ total: 46, matched: 46 })).toBe('46 results');
  expect(countLabel({ total: 200, matched: 0 })).toBe('200 results'); // meaning search only
});
