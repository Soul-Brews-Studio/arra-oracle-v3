/** `host.chrome.sidebar('collapsed' | 'shown')` (next to chrome.subnav), and `@arra/ui` carrying the chrome components. */
import { afterEach, expect, test } from 'bun:test';
import * as UiShared from '@ui-oracle/shared-ui';
import { createHost } from '../host';
import { HOST_MODULES } from '../host-modules';

const g = globalThis as Record<string, unknown>;
const dataset: Record<string, string> = {};
g.document ??= { documentElement: { dataset } };
const html = () => (g.document as { documentElement: { dataset: Record<string, string> } }).documentElement.dataset;
const host = () => createHost('p', { setTitle: () => {}, controls: null });

afterEach(() => host().chrome.sidebar('shown'));

test('chrome has both folds: subnav and sidebar', () => {
  expect(Object.keys(host().chrome).sort()).toEqual(['sidebar', 'subnav']);
});

test("sidebar('collapsed') folds the sidebar to its rail, and 'shown' gives it back", () => {
  host().chrome.sidebar('collapsed');
  expect(UiShared.getSidebarState().forced).toBe(true);
  expect(html().sidebar).toBe('collapsed');
  host().chrome.sidebar('shown');
  expect(UiShared.getSidebarState().forced).toBeNull();
  expect(html().sidebar).toBeUndefined();
});

test('@arra/ui is lent the chrome components and they are the Studio\'s own instances', () => {
  for (const name of ['AppShell', 'AppSidebar', 'useChromeLayout']) {
    expect(HOST_MODULES['@arra/ui'][name]).toBe((UiShared as Record<string, unknown>)[name]);
    expect(typeof HOST_MODULES['@arra/ui'][name]).toBe('function');
  }
});
