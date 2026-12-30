/** The header draws a one-page section as one pill and no tab tray (no "Feed" pill over a lone "Feed" tab). */
import '../AppSidebar/__tests__/env';
import { afterAll, expect, test } from 'bun:test';
import { createElement } from 'react';
import { render } from '../AppSidebar/__tests__/env';
import { DEFAULT_SECTIONS, setSections } from '../../sections';
import { SectionLinks, SectionSubnav } from '../SectionNav';

setSections([
  { key: 'overview', label: 'Overview', tabs: [{ label: 'Summary', path: '/summary' }, { label: 'Activity', path: '/activity' }] },
  { key: 'feed', label: 'Feed', tabs: [{ label: 'Feed', path: '/feed' }] },
]);
afterAll(() => setSections(DEFAULT_SECTIONS));

test('on /feed: the Feed pill is lit, and the tray holds no tab', () => {
  const markup = render(createElement('div', null, createElement(SectionLinks), createElement(SectionSubnav)), '/feed');
  expect(markup).toMatch(/<a[^>]*href="\/feed"[^>]*aria-current="page"|<a[^>]*aria-current="page"[^>]*href="\/feed"/);
  expect(markup).not.toContain('role="tab"');
  expect(markup.match(/>Feed</g)?.length).toBe(1);
});
