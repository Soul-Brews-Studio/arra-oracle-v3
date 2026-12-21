/** The "+N" avatar sits outside the radiogroup and opens the full list (a listbox popup). */
import { expect, test } from 'bun:test';
import { drawRow, many, radios } from './space-kit';

test('10 spaces: 8 radios and a "+3" button that opens the list', () => {
  const html = drawRow('all', many(9));
  expect(radios(html).length).toBe(8);
  const more = /<button[^>]*data-space-more[^>]*>([^<]*)<\/button>/.exec(html);
  expect(more?.[1]).toBe('+3');
  expect(more?.[0]).toContain('aria-haspopup="listbox"');
  expect(more?.[0]).toContain('aria-label="3 more spaces"');
  expect(more?.[0]).not.toContain('role="radio"');
});

test('six spaces: no "+N"', () => {
  expect(drawRow()).not.toContain('data-space-more');
});
