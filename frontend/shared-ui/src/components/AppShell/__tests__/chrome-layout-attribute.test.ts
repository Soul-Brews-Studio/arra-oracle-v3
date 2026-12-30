/** useChromeLayout's store: the choice sets html[data-chrome], is saved under `arra:chrome-layout`, and defaults to the sidebar (Nat 2026-12-09). */
import '../../AppSidebar/__tests__/env';
import { beforeEach, expect, test } from 'bun:test';
import { html, storage } from '../../AppSidebar/__tests__/env';
import { CHROME_KEY, getChromeLayout, resetChromeLayout, setChromeLayout } from '../use-chrome-layout';

beforeEach(() => { storage.clear(); resetChromeLayout(); });

test('with nothing saved the sidebar is the layout, and html says so', () => {
  expect(getChromeLayout()).toBe('sidebar');
  expect(html().chrome).toBe('sidebar');
});

test('choosing the header sets html[data-chrome] and saves the choice', () => {
  setChromeLayout('header');
  expect(html().chrome).toBe('header');
  expect(storage.getItem(CHROME_KEY)).toBe('header');
});

test('a saved header choice survives a reload, and switching back restores the sidebar', () => {
  setChromeLayout('header');
  resetChromeLayout();
  expect(getChromeLayout()).toBe('header');
  setChromeLayout('sidebar');
  expect(html().chrome).toBe('sidebar');
  expect(storage.getItem(CHROME_KEY)).toBe('sidebar');
});

test('a saved value that is neither layout is the sidebar', () => {
  storage.setItem(CHROME_KEY, 'floating');
  resetChromeLayout();
  expect(getChromeLayout()).toBe('sidebar');
});
