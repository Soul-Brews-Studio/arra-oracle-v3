/** A group opens on a click, a second click closes it, and opening one never closes another (Nat 2026-12-20:
 *  "when click new menu never close the old"). The reducer the click runs, and what is drawn. */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { createElement } from 'react';
import { MENU, render } from './env';
import { DEFAULT_SECTIONS, setSections } from '../../../sections';
import { AppSidebar } from '../AppSidebar';
import { dispatchSidebar, getSidebarState, resetSidebarState, sidebarReducer } from '../sidebar-store';

setSections(MENU);
beforeEach(() => { localStorage.clear(); resetSidebarState(); });
afterAll(() => { setSections(DEFAULT_SECTIONS); localStorage.clear(); resetSidebarState(); });

const closed = { collapsed: false, open: [] as string[], forced: null };
const expanded = (markup: string, key: string) => new RegExp(`aria-expanded="true"[^>]*aria-controls="sb-sub-${key}"`).test(markup);

test('reducer: a click opens a group, a second click on it closes it, a click on another keeps both open', () => {
  const opened = sidebarReducer(closed, { type: 'toggle-group', key: 'hub' });
  expect(opened.open).toEqual(['hub']);
  expect(sidebarReducer(opened, { type: 'toggle-group', key: 'hub' }).open).toEqual([]);
  const both = sidebarReducer(opened, { type: 'toggle-group', key: 'overview' });
  expect(both.open).toEqual(['hub', 'overview']);
  expect(sidebarReducer(both, { type: 'toggle-group', key: 'hub' }).open).toEqual(['overview']);
});

test('the page you are on opening its group leaves the other open groups open', () => {
  const opened = sidebarReducer(closed, { type: 'toggle-group', key: 'hub' });
  expect(sidebarReducer(opened, { type: 'open-group', key: 'search' }).open).toEqual(['hub', 'search']);
});

test('the page you are on opening its group does not close it when it runs twice', () => {
  const once = sidebarReducer(closed, { type: 'open-group', key: 'hub' });
  expect(sidebarReducer(once, { type: 'open-group', key: 'hub' })).toBe(once);
});

test('drawn: the open group is aria-expanded, and closed again after the second click', () => {
  const draw = () => render(createElement(AppSidebar, null, 'page'));
  expect(expanded(draw(), 'hub')).toBe(false);
  dispatchSidebar({ type: 'toggle-group', key: 'hub' });
  expect(getSidebarState().open).toEqual(['hub']);
  expect(expanded(draw(), 'hub')).toBe(true);
  expect(expanded(draw(), 'overview')).toBe(false);
  dispatchSidebar({ type: 'toggle-group', key: 'overview' });
  expect(expanded(draw(), 'hub')).toBe(true);
  expect(expanded(draw(), 'overview')).toBe(true);
  dispatchSidebar({ type: 'toggle-group', key: 'hub' });
  expect(expanded(draw(), 'hub')).toBe(false);
  expect(expanded(draw(), 'overview')).toBe(true);
});
