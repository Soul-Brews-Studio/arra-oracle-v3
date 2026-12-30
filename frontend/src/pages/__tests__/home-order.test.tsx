// The Advanced home (Nat 2026-12-21): the search box first, then how many records there are, then Activity.
import '../../components/__tests__/mode-kit';
import { createElement } from 'react';
import { expect, test } from 'bun:test';
import { draw } from '../../components/__tests__/mode-kit';
import { Home } from '../Home';

test('/ draws the search form, then the totals, then the Activity block', () => {
  const markup = draw(createElement(Home), '/');
  const search = markup.indexOf('data-search-box');
  const totals = markup.indexOf('data-totals');
  const activity = markup.indexOf('data-activity');
  expect(search).toBeGreaterThan(-1);
  expect(totals).toBeGreaterThan(search);
  expect(activity).toBeGreaterThan(totals);
  expect(markup).toMatch(/<form[^>]*role="search"[^>]*action="\/search"/);
});
