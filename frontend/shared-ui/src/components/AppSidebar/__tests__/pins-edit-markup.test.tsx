/** Shortcuts markup: hidden when empty outside arrange mode; a real <a href> with label and aria-current; a drop zone in arrange mode. */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { createElement } from 'react';
import { MENU, render, storage } from './env';
import { DEFAULT_SECTIONS, setSections } from '../../../sections';
import { AppSidebar } from '../AppSidebar';
import { SidebarPins } from '../SidebarPins';
import { resetNavState, setNavEditing, setNavLayout } from '../nav-store';
import { resetSidebarState } from '../sidebar-store';

setSections(MENU);
beforeEach(() => { storage.clear(); resetNavState(); resetSidebarState(); });
afterAll(() => { setSections(DEFAULT_SECTIONS); storage.clear(); resetNavState(); resetSidebarState(); });

const drawn = (at = '/summary') => render(createElement(AppSidebar, null, createElement(SidebarPins)), at);
const layout = (pinned: string[]) => ({ v: 1 as const, order: [], place: {}, hidden: [], pinned });

test('nothing pinned, not arranging: no shortcuts area at all', () => {
  expect(drawn()).not.toContain('data-pins');
});

test('pinned pages are real links with the page label, the current one marked aria-current', () => {
  setNavLayout(layout(['/summary', '/ask']));
  const html = drawn('/ask');
  expect(html).toContain('data-pins');
  const tag = (href: string) => [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]).find((x) => x.includes('class="sb-pinlink"') && x.includes(`href="${href}"`)) ?? '';
  expect(tag('/ask')).toContain('aria-label="Ask"');
  expect(tag('/ask')).toContain('aria-current="page"');
  expect(tag('/summary')).toContain('aria-label="Summary"');
  expect(tag('/summary')).not.toContain('aria-current');
  const bar = html.slice(html.indexOf('data-pins'), html.indexOf('drawer-side'));
  expect(bar.match(/aria-current="page"/g)?.length).toBe(1);
  expect(html).not.toContain('data-grip="pin:');                          // no grips outside arrange mode
});

test('arrange mode, nothing pinned: the area is a drop zone for rows and pins, with the empty hint', () => {
  setNavEditing(true);
  const html = drawn();
  expect(html).toContain('data-dz="#pins"');
  expect(html).toContain('data-dz-accept="row pin"');
  expect(html).toContain('data-dz-axis="x"');
  expect(html).toContain('pins.label');
  expect(html).toContain('pins.empty');
});

test('arrange mode with pins: a grip, a no-link icon and an unpin button per pin; a Pin button on every sidebar row', () => {
  setNavLayout(layout(['/ask', '/summary']));
  setNavEditing(true);
  const html = drawn();
  expect(html).toContain('data-dz-item="pin:/ask"');
  expect(html).toContain('data-grip="pin:/ask"');
  expect(html).toContain('data-grip="pin:/summary"');
  expect(html.split('aria-label="pins.unpin"').length - 1).toBeGreaterThanOrEqual(2);
  expect(html.split('data-pin-btn="').length - 1).toBe(5);                // 5 rows in the menu fixture
  expect(html).toContain('data-pin-btn="/ask" aria-pressed="true"');
});
