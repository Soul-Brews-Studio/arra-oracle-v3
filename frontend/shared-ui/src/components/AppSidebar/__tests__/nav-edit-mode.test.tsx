/** Edit mode draws a grip and up/down buttons per row and group, the hidden zone, Reset and Done, and no links. */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { createElement } from 'react';
import { MENU, hrefs, render, storage } from './env';
import { DEFAULT_SECTIONS, setSections } from '../../../sections';
import { AppSidebar } from '../AppSidebar';
import { setNavEditing, setNavLayout } from '../nav-store';
import { resetSidebarState } from '../sidebar-store';

setSections(MENU);
beforeEach(() => { storage.clear(); resetSidebarState(); });
afterAll(() => { setSections(DEFAULT_SECTIONS); storage.clear(); resetSidebarState(); });

const drawn = () => render(createElement(AppSidebar, null, 'page'));
const count = (markup: string, needle: string) => markup.split(needle).length - 1;

test('normal mode: no edit body, the Arrange button is there', () => {
  const html = drawn();
  expect(html).not.toContain('data-sb-edit');
  expect(html).toContain('data-sb-arrange');
});

test('edit mode: a grip per group and row, up/down buttons, groups drawn open, the hidden zone, Reset and Done', () => {
  setNavEditing(true);
  const html = drawn();
  expect(html).toContain('data-sb-edit');
  expect(count(html, 'data-grip="')).toBe(3 + 5);                 // 3 groups + 5 rows
  expect(count(html, 'aria-label="sidebar.moveUp"')).toBe(3 + 5);   // the t() catalog is not loaded here: keys show
  expect(count(html, 'aria-label="sidebar.moveDown"')).toBe(3 + 5);
  expect(html).toContain('data-sb-hidden');
  expect(html).toContain('sidebar.hiddenZone');
  expect(html).toContain('sidebar.reset');
  expect(html).toContain('sidebar.done');
  expect(hrefs(html).filter((h) => h.startsWith('/'))).toEqual([]);   // no page links while arranging
});

test('edit mode lists a hidden row in the hidden zone with a Show button, and draws the arranged order outside it', () => {
  setNavLayout({ v: 1, order: ['ask'], place: {}, hidden: ['/activity'] });
  setNavEditing(true);
  const html = drawn();
  const zone = html.slice(html.indexOf('data-sb-hidden'));
  expect(zone).toContain('sidebar.showAgain');
  expect(html.indexOf('data-grip="ask"')).toBeLessThan(html.indexOf('data-grip="overview"'));
});

test('the normal sidebar draws the person order, and the hidden page is not a link', () => {
  setNavLayout({ v: 1, order: ['ask', '/activity'], place: {}, hidden: ['/hub'] });
  const links = hrefs(drawn());
  expect(links).toEqual(['/ask', '/activity', '/summary', '/hub?tab=nodes']);
});
