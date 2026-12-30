/** A group of one page (Feed > Feed) is drawn as ONE row: the group's icon and name, linking to the page; no caret, no submenu. */
import './env';
import { afterAll, expect, test } from 'bun:test';
import { createElement } from 'react';
import { render } from './env';
import { DEFAULT_SECTIONS, setSections } from '../../../sections';
import { AppSidebar } from '../AppSidebar';
import { ICONS } from '../icons';

setSections([
  { key: 'overview', label: 'Overview', tabs: [{ label: 'Summary', path: '/summary' }, { label: 'Activity', path: '/activity' }] },
  { key: 'feed', label: 'Feed', tabs: [{ label: 'Feed', path: '/feed' }] },
]);
afterAll(() => setSections(DEFAULT_SECTIONS));

test('the one-page group is a single lit link with its icon; its name shows once and it has no submenu', () => {
  const markup = render(createElement(AppSidebar, null, 'page'), '/feed');
  const entry = /<li[^>]*data-sb-node="feed"[^>]*>([\s\S]*?)<\/li>/.exec(markup)?.[1] ?? '';
  expect(entry).toMatch(/<a[^>]*href="\/feed"/);
  expect(entry).toMatch(/aria-current="page"/);
  expect(entry).toContain('sb-icon');
  expect(entry).not.toContain('sb-caret');
  expect(markup).not.toContain('sb-sub-feed');
  expect(markup.match(/>Feed</g)?.length).toBe(1);
  expect(ICONS.feed).toBeDefined();
  // a real group keeps its head and submenu
  expect(markup).toContain('aria-controls="sb-sub-overview"');
});
