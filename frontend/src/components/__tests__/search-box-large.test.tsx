// The search box is large (Nat 2026-12-22: "make the search box bigger; it gets used more"): the shared box on Home and
// Feed is h-14 with text-lg, like the Search page's own box.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { draw } from './mode-kit';
import { SearchBox } from '../SearchBox';

test('the shared search box is the large size', () => {
  const html = draw(createElement(SearchBox), '/');
  expect(html).toMatch(/<input[^>]*class="[^"]*input-lg[^"]*h-14[^"]*text-lg/);
});

test('the Search page input is the large size too', () => {
  const src = readFileSync(new URL('../../pages/Search.tsx', import.meta.url), 'utf8');
  expect(src).toContain('input-lg h-14 flex-1 min-w-0 text-lg');
});
