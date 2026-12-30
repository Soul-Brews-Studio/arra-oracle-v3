/** Nat 09 Dec: "if we in menu editor please expand all menu". The Menu editor turns expand-all on; leaving turns it off. */
import { afterEach, expect, test } from 'bun:test';
import { getSidebarState, setSidebarExpandAll, sidebarReducer } from '../sidebar-store';

const base = { collapsed: false, open: ['search'], forced: null };

afterEach(() => setSidebarExpandAll(false));

test('expand-all on keeps the open groups as they were, so leaving the editor restores it', () => {
  const on = sidebarReducer(base, { type: 'expand-all', value: true });
  expect(on.expandAll).toBe(true);
  expect(on.open).toEqual(['search']);
  expect(sidebarReducer(on, { type: 'expand-all', value: false })).toEqual({ ...base, expandAll: false });
});

test('the same value twice is the same state (no re-render)', () => {
  expect(sidebarReducer(base, { type: 'expand-all', value: false })).toBe(base);
});

test('setSidebarExpandAll flips the shared store and is never saved', () => {
  setSidebarExpandAll(true);
  expect(getSidebarState().expandAll).toBe(true);
  expect(globalThis.localStorage?.getItem('arra:sidebar-expand-all') ?? null).toBeNull();
  setSidebarExpandAll(false);
  expect(getSidebarState().expandAll).toBe(false);
});
