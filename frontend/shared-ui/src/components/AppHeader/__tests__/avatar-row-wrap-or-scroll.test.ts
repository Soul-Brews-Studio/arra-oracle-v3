/** In the sidebar the row wraps inside the sidebar width; in the header (and on a phone) it scrolls sideways inside itself, never the page. */
import { expect, test } from 'bun:test';
import { drawRow } from './space-kit';

const outer = (html: string) => /data-space-avatars[^>]*><div class="([^"]*)"/.exec(html)?.[1] ?? '';
const scroller = (html: string) => /<div class="([^"]*)" data-space-scroller/.exec(html)?.[1] ?? '';

test('header: the avatars scroll inside their own strip, and the row never grows past its container', () => {
  const html = drawRow('all', undefined, false);
  expect(outer(html)).toContain('flex-nowrap');
  expect(scroller(html)).toContain('overflow-x-auto');
  expect(scroller(html)).toContain('min-w-0');
  expect(html).toMatch(/class="[^"]*min-w-0 max-w-full[^"]*" data-space-avatars/);
});

test('sidebar: the row wraps and does not scroll', () => {
  const html = drawRow('all', undefined, true);
  expect(outer(html)).toContain('flex-wrap');
  expect(html).not.toContain('overflow-x-auto');
  expect(html).not.toContain('data-space-scroller');
});
