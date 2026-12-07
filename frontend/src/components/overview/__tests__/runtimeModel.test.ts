/** Summary's live strip: requests per minute between samples, the series reset on a restart, and the sparkline. */
import { expect, test } from 'bun:test';
import { addSample, ratesFrom, sparkPath } from '../runtimeModel';

test('requests per minute between neighbouring samples, never negative', () => {
  const s = [{ at: 0, count: 100 }, { at: 10_000, count: 110 }, { at: 20_000, count: 110 }, { at: 30_000, count: 140 }];
  expect(ratesFrom(s)).toEqual([60, 0, 180]);
});

test('a restart (the counter went down) starts the series again; only the newest samples are kept', () => {
  let s = [{ at: 0, count: 500 }, { at: 10_000, count: 520 }];
  s = addSample(s, { at: 20_000, count: 3 });
  expect(s).toEqual([{ at: 20_000, count: 3 }]);
  for (let i = 1; i <= 40; i++) s = addSample(s, { at: 20_000 + i * 10_000, count: 3 + i });
  expect(s.length).toBe(31);
  expect(s[30].count).toBe(43);
});

test('sparkline: the largest value 2 px under the top, zero on the floor, area closed to the bottom', () => {
  expect(sparkPath([5], 240, 44)).toBeNull();
  const p = sparkPath([0, 10, 5], 240, 44)!;
  expect(p.line).toBe('0,42 120,2 240,22');
  expect(p.area).toBe('M0,44 L0,42 L120,2 L240,22 L240,44 Z');
  expect(p.last).toEqual([240, 22]);
});
