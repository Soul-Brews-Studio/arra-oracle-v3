/** A group opens on a click, and a second click on the open group closes it (the reducer the click runs, and what is drawn). */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { createElement } from 'react';
import { MENU, render } from './env';
import { DEFAULT_SECTIONS, setSections } from '../../../sections';
import { AppSidebar } from '../AppSidebar';
import { dispatchSidebar, getSidebarState, resetSidebarState, sidebarReducer } from '../sidebar-store';

setSections(MENU);
beforeEach(() => { localStorage.clear(); resetSidebarState(); });
afterAll(() => { setSections(DEFAULT_SECTIONS); localStorage.clear(); resetSidebarState(); });

const closed = { collapsed: false, open: null, forced: null };
const expanded = (markup: string, key: string) => new RegExp(`aria-expanded="true"[^>]*aria-controls="sb-sub-${key}"`).test(markup);

test('reducer: a click opens a group, a second click on it closes it, a click on another switches', () => {
  const opened = sidebarReducer(closed, { type: 'toggle-group', key: 'hub' });
  expect(opened.open).toBe('hub');
  expect(sidebarReducer(opened, { type: 'toggle-group', key: 'hub' }).open).toBeNull();
  expect(sidebarReducer(opened, { type: 'toggle-group', key: 'overview' }).open).toBe('overview');
});

test('the page you are on opening its group does not close it when it runs twice', () => {
  const once = sidebarReducer(closed, { type: 'open-group', key: 'hub' });
  expect(sidebarReducer(once, { type: 'open-group', key: 'hub' })).toBe(once);
});

test('drawn: the open group is aria-expanded, and closed again after the second click', () => {
  const draw = () => render(createElement(AppSidebar, null, 'page'));
  expect(expanded(draw(), 'hub')).toBe(false);
  dispatchSidebar({ type: 'toggle-group', key: 'hub' });
  expect(getSidebarState().open).toBe('hub');
  expect(expanded(draw(), 'hub')).toBe(true);
  expect(expanded(draw(), 'overview')).toBe(false);
  dispatchSidebar({ type: 'toggle-group', key: 'hub' });
  expect(expanded(draw(), 'hub')).toBe(false);
});
