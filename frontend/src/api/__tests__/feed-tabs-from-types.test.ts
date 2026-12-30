// The Feed's tab row comes from the content types (each type's `feed` setting); the four classic tabs when the list fails.
import { expect, test } from 'bun:test';
import { FEED_TYPES, loadFeedTabs, tabsFromTypes } from '../feed';

const T = (key: string, feed: object, label = { en: key, th: key }) => ({ key, enabled: true, label, feed });

test('All first, then the types with feed.tab by feed.order; a type without a tab stays off the row', () => {
  const tabs = tabsFromTypes({ types: [T('retro', { tab: true, order: 30 }), T('book', { tab: true, order: 25, all: false }, { en: 'Books', th: 'หนังสือ' }), T('principle', { tab: true, order: 10 }), T('decision', { tab: false })] });
  expect(tabs.map((t) => t.type)).toEqual(['all', 'principle', 'book', 'retro']);
  expect(tabs[2].label).toEqual({ en: 'Books', th: 'หนังสือ' });
});

test('a failing or odd answer falls back to the four classic tabs', async () => {
  expect(tabsFromTypes({})).toEqual([...FEED_TYPES]);
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response('no', { status: 500 })) as unknown as typeof fetch;
  try { expect(await loadFeedTabs()).toEqual([...FEED_TYPES]); } finally { globalThis.fetch = real; }
});
