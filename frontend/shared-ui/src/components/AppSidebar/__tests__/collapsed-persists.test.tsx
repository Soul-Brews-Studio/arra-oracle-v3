/** The icon-rail choice is the user's and survives a reload; a plugin's fold (chrome.sidebar) is not saved. */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { createElement } from 'react';
import { html, MENU, render, storage } from './env';
import { DEFAULT_SECTIONS, setSections } from '../../../sections';
import { AppSidebar } from '../AppSidebar';
import { COLLAPSED_KEY, dispatchSidebar, getSidebarState, resetSidebarState, setSidebarMode } from '../sidebar-store';

setSections(MENU);
beforeEach(() => { storage.clear(); resetSidebarState(); });
afterAll(() => { setSections(DEFAULT_SECTIONS); storage.clear(); resetSidebarState(); });

const drawn = () => render(createElement(AppSidebar, null, 'page'));

test('collapsing writes localStorage, and a reload (re-reading it) comes back collapsed', () => {
  expect(drawn()).toContain('data-collapsed="false"');
  dispatchSidebar({ type: 'toggle-collapsed' });
  expect(storage.getItem(COLLAPSED_KEY)).toBe('1');
  resetSidebarState();                       // what a page load does
  expect(getSidebarState().collapsed).toBe(true);
  expect(drawn()).toContain('data-collapsed="true"');
  dispatchSidebar({ type: 'toggle-collapsed' });
  expect(storage.getItem(COLLAPSED_KEY)).toBe('0');
  resetSidebarState();
  expect(getSidebarState().collapsed).toBe(false);
});

test('the open groups are kept too, all of them', () => {
  dispatchSidebar({ type: 'toggle-group', key: 'hub' });
  dispatchSidebar({ type: 'toggle-group', key: 'search' });
  resetSidebarState();
  expect(getSidebarState().open).toEqual(['hub', 'search']);
});

test('an open group saved by the old one-at-a-time sidebar (a plain key) still reads', () => {
  localStorage.setItem('arra:sidebar-open', 'hub');
  resetSidebarState();
  expect(getSidebarState().open).toEqual(['hub']);
});

test('a plugin fold shows the rail without saving it, and lifting it restores the saved choice', () => {
  setSidebarMode('collapsed');
  expect(drawn()).toContain('data-collapsed="true"');
  expect(html().sidebar).toBe('collapsed');
  expect(storage.getItem(COLLAPSED_KEY)).toBeNull();
  setSidebarMode('shown');
  expect(drawn()).toContain('data-collapsed="false"');
  expect(html().sidebar).toBeUndefined();
});
