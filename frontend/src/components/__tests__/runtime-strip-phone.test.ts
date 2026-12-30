/** Nat 09 Dec (phone screenshot): the live card's stats and chart overlapped at 390 px. Below md each takes its own row. */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = readFileSync(join(import.meta.dir, '..', 'overview', 'RuntimeStrip.tsx'), 'utf8');

test('the stats row is full width on a phone and shares the row from md up', () => {
  expect(src).toContain('basis-full flex-wrap gap-x-7 gap-y-3 md:flex-1 md:basis-auto');
});

test('the chart is full width on a phone and 240 px from md up', () => {
  expect(src).toContain('basis-full flex-col gap-1.5 md:w-[240px] md:shrink-0 md:basis-auto');
  expect(src).toContain('width="100%"');
});
