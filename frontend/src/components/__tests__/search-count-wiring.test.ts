// The Search page and the command palette hand the whole answer to the count line: `matched` reaches the screen (#3466).
import './mode-kit';
import { mount } from './dom-kit';
import { afterAll, expect, test } from 'bun:test';
import { createElement } from 'react';
import { CommandPalette } from '../CommandPalette';
import { Search } from '../../pages/Search';

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: unknown) => Response.json(String(input).includes('/search?')
  ? { results: [], total: 36, matched: 300, matchedCapped: true, query: 'git' } : {})) as typeof fetch;
afterAll(() => { globalThis.fetch = realFetch; });

test('the Search page', async () => {
  const page = await mount(createElement(Search), '/search?q=fern');
  expect(page.text()).toContain('36 results · 300+ matching parts for "fern"');
  await page.unmount();
});

test('the command palette', async () => {
  const palette = await mount(createElement(CommandPalette, { onClose: () => {} }));
  await palette.press('git workflow');
  expect(palette.text()).toContain('36 results · 300+ matching parts');
  await palette.unmount();
});
