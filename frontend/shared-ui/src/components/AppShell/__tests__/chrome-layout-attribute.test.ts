/** useChromeLayout's store: the choice sets html[data-chrome], is saved under `arra:chrome-layout`, and defaults to the header. */
import '../../AppSidebar/__tests__/env';
import { beforeEach, expect, test } from 'bun:test';
import { html, storage } from '../../AppSidebar/__tests__/env';
import { CHROME_KEY, getChromeLayout, resetChromeLayout, setChromeLayout } from '../use-chrome-layout';

beforeEach(() => { storage.clear(); resetChromeLayout(); });

test('with nothing saved the header is the layout, and html says so', () => {
  expect(getChromeLayout()).toBe('header');
  expect(html().chrome).toBe('header');
});

test('choosing the sidebar sets html[data-chrome] and saves the choice', () => {
  setChromeLayout('sidebar');
  expect(html().chrome).toBe('sidebar');
  expect(storage.getItem(CHROME_KEY)).toBe('sidebar');
  expect(CHROME_KEY).toBe('arra:chrome-layout');
});

test('a reload (re-reading the saved choice) comes back in the sidebar, and switching back restores the header', () => {
  setChromeLayout('sidebar');
  resetChromeLayout();
  expect(getChromeLayout()).toBe('sidebar');
  expect(html().chrome).toBe('sidebar');
  setChromeLayout('header');
  expect(html().chrome).toBe('header');
  expect(storage.getItem(CHROME_KEY)).toBe('header');
});

test('a saved value that is neither layout is the header', () => {
  storage.setItem(CHROME_KEY, 'floating');
  resetChromeLayout();
  expect(getChromeLayout()).toBe('header');
});
