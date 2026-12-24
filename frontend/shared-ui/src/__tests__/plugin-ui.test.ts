/** `@arra/ui` is a contract with every plugin bundle: the export list must not change by accident. */
import { expect, test } from 'bun:test';
import * as ui from '../plugin-ui';
import * as all from '../index';

const CONTRACT = ['AppLink', 'AppShell', 'AppSidebar', 'EmptyState', 'PageHeader', 'PageShell', 'PillRow', 'Segmented', 'UI', 'formatD', 'formatN', 'pillClass', 't', 'useBase', 'useChromeLayout', 'useLocale', 'useNavTo', 'useT'];

test('a plugin bundle sees exactly these shared-ui names', () => {
  expect(Object.keys(ui).sort()).toEqual(CONTRACT);
});

test('every name is the same instance the Studio uses, not a copy', () => {
  for (const name of CONTRACT) expect((ui as Record<string, unknown>)[name]).toBe((all as Record<string, unknown>)[name]);
});
