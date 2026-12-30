/** One menu, two drawings: the header and the sidebar link to the same set of pages for one menu fixture. */
import { afterAll, expect, test } from 'bun:test';
import { createElement } from 'react';
import { hrefs, MENU, render } from './env';
import { DEFAULT_SECTIONS, setSections } from '../../../sections';
import { SectionLinks, SectionSubnav } from '../../SectionNav';
import { AppSidebar } from '../AppSidebar';

setSections(MENU);
afterAll(() => setSections(DEFAULT_SECTIONS));

/** The header shows the section row, and the current section's tabs: so walk every section to see every page it can reach. */
const headerPaths = () => new Set(MENU.flatMap((s) => hrefs(render(createElement('div', null, createElement(SectionLinks), createElement(SectionSubnav)), s.tabs[0].path))));
const sidebarPaths = () => new Set(hrefs(render(createElement(AppSidebar, null, 'page'))));

test('the sidebar links to every page the header can reach, and to nothing else', () => {
  const header = [...headerPaths()].sort();
  const sidebar = [...sidebarPaths()].sort();
  expect(sidebar).toEqual(header);
  expect(sidebar).toEqual(['/activity', '/ask', '/hub', '/hub?tab=nodes', '/summary']);
});

test('every section of two or more pages is a group with a row per page; a one-page section is one row', () => {
  const markup = render(createElement(AppSidebar, null, 'page'));
  const groups = MENU.filter((s) => s.tabs.length > 1);
  for (const s of groups) expect(markup).toContain(`aria-controls="sb-sub-${s.key}"`);
  expect(markup).not.toContain('aria-controls="sb-sub-ask"');
  expect(markup.match(/class="sb-row"/g)?.length).toBe(groups.reduce((n, s) => n + s.tabs.length, 0));
});

test('the row of the page you are on is the lit one, and only one', () => {
  const markup = render(createElement(AppSidebar, null, 'page'), '/hub?tab=nodes');
  expect(markup.match(/aria-current="page"/g)?.length).toBe(1);
  expect(/<a[^>]*aria-current="page"[^>]*href="\/hub\?tab=nodes"/.test(markup) || /<a[^>]*href="\/hub\?tab=nodes"[^>]*aria-current="page"/.test(markup)).toBe(true);
});
