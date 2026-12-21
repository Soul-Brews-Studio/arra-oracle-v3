// The Feed carries a search box on top (Nat 2026-12-22: "Feed first, then Search; the search box on top of the Feed"):
// a GET form to /search with `q`, drawn above the filter row; and Oracle mode's menu lists Feed before Search.
import { expect, test } from 'bun:test';
import { sectionsForMode } from '@ui-oracle/shared-ui';
import { drawFeed } from './kit';

test('a search form to /search?q= sits above the filter row', () => {
  const markup = drawFeed();
  expect(markup).toMatch(/<form[^>]*role="search"[^>]*action="\/search"[^>]*method="get"/);
  expect(markup).toMatch(/<input[^>]*type="search"[^>]*name="q"/);
  expect(markup.indexOf('data-feed-search')).toBeLessThan(markup.indexOf('data-feed-filter'));
});

test('Oracle mode lists Feed before Search', () => {
  const tab = (path: string) => ({ path, label: path });
  const menu = [{ key: 'main', label: 'Main', tabs: [tab('/search'), tab('/feed'), tab('/settings')] }] as never;
  expect(sectionsForMode(menu, 'oracle').map((s) => s.key)).toEqual(['feed', 'search', 'settings']);
});
