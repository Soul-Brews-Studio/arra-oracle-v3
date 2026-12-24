/** The layout is kept in localStorage and survives a reload; a garbage value reads as none; editing is never saved. */
import { beforeEach, expect, test } from 'bun:test';
import { storage } from './env';
import { LAYOUT_KEY, getNavState, setNavEditing, setNavLayout } from '../nav-store';
import { resetSidebarState } from '../sidebar-store';

beforeEach(() => { storage.clear(); resetSidebarState(); });

const layout = { v: 1 as const, order: ['hub', 'overview'], place: { '/ask': 'hub' }, hidden: ['/activity'] };

test('a saved layout comes back after a reload', () => {
  setNavLayout(layout);
  expect(JSON.parse(storage.getItem(LAYOUT_KEY)!)).toEqual(layout);
  resetSidebarState();                    // what a page load does
  expect(getNavState().layout).toEqual(layout);
});

test('reset removes the key', () => {
  setNavLayout(layout);
  setNavLayout(null);
  expect(storage.getItem(LAYOUT_KEY)).toBeNull();
});

test('garbage, an old version or a wrong shape reads as no layout', () => {
  for (const bad of ['{not json', '"x"', '[]', '{"v":2,"order":[]}', 'null']) {
    storage.setItem(LAYOUT_KEY, bad);
    resetSidebarState();
    expect([bad, getNavState().layout]).toEqual([bad, null]);
  }
});

test('editing is never saved: a reload leaves edit mode', () => {
  setNavEditing(true);
  expect(getNavState().editing).toBe(true);
  expect(storage.getItem(LAYOUT_KEY)).toBeNull();
  resetSidebarState();
  expect(getNavState().editing).toBe(false);
});
