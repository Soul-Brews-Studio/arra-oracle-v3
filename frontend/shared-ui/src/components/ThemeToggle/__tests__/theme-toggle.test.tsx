/** theme.ts: dark by default (html[data-theme] = arra), the toggle flips to light (arra-light) and the choice is saved. */
import '../../AppSidebar/__tests__/env';
import { beforeEach, expect, test } from 'bun:test';
import { html, storage } from '../../AppSidebar/__tests__/env';
import { THEME_KEY, getTheme, resetTheme, toggleTheme } from '../../../theme';

beforeEach(() => { storage.clear(); resetTheme(); });

test('default is dark: html[data-theme] = arra', () => {
  expect(getTheme()).toBe('dark');
  expect(html().theme).toBe('arra');
});

test('toggle flips to light, saves it, and back', () => {
  toggleTheme();
  expect(getTheme()).toBe('light');
  expect(storage.getItem(THEME_KEY)).toBe('light');
  expect(html().theme).toBe('arra-light');
  toggleTheme();
  expect(html().theme).toBe('arra');
});

test('a saved light choice is read back', () => {
  storage.setItem(THEME_KEY, 'light');
  resetTheme();
  expect(getTheme()).toBe('light');
});
