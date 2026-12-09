/** adoptServerLayout: the server's menu layout (oracle_menu_set { layout }) is taken when newer than this browser's own pick. */
import '../../AppSidebar/__tests__/env';
import { beforeEach, expect, test } from 'bun:test';
import { html, storage } from '../../AppSidebar/__tests__/env';
import { CHROME_AT_KEY, CHROME_KEY, adoptServerLayout, getChromeLayout, resetChromeLayout, setChromeLayout } from '../use-chrome-layout';

beforeEach(() => { storage.clear(); resetChromeLayout(); });

test('a browser that never picked takes the server layout', () => {
  expect(adoptServerLayout('header', 1000)).toBe(true);
  expect(getChromeLayout()).toBe('header');
  expect(html().chrome).toBe('header');
  expect(storage.getItem(CHROME_KEY)).toBe('header');
  expect(storage.getItem(CHROME_AT_KEY)).toBe('1000');
});

test('a server layout set after the browser picked wins', () => {
  setChromeLayout('sidebar');
  expect(adoptServerLayout('header', Date.now() + 60_000)).toBe(true);
  expect(getChromeLayout()).toBe('header');
});

test('a pick made after the server was set holds', () => {
  setChromeLayout('header');
  expect(adoptServerLayout('sidebar', Date.now() - 60_000)).toBe(false);
  expect(getChromeLayout()).toBe('header');
});

test('the same server value is not taken twice, and a later pick beats it', () => {
  adoptServerLayout('header', 1000);
  expect(adoptServerLayout('header', 1000)).toBe(false);
  setChromeLayout('sidebar');
  expect(adoptServerLayout('header', 1000)).toBe(false);
  expect(getChromeLayout()).toBe('sidebar');
});

test('nothing set on the server, or a bad value, changes nothing', () => {
  setChromeLayout('header');
  expect(adoptServerLayout('sidebar', null)).toBe(false);
  expect(adoptServerLayout('floating', Date.now() + 1)).toBe(false);
  expect(getChromeLayout()).toBe('header');
});
