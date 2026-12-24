/** The hint under a plugin setting never starts with a stray comma (the arra plugin's dbBackend read ', default "sqlite"'). */
import { expect, test } from 'bun:test';
import { settingHint } from '../setting-hint';

test('no description: the default alone, no leading comma', () => {
  expect(settingHint(undefined, '', 'default "sqlite"')).toBe('default "sqlite"');
  expect(settingHint('', '', 'default "none"')).toBe('default "none"');
});

test('description, range and default join with one comma before the default', () => {
  expect(settingHint('How many rows', ' (1 to 50)', 'default 10')).toBe('How many rows (1 to 50), default 10');
});

test('range with no description, and nothing at all', () => {
  expect(settingHint(undefined, ' (1 to 50)', '')).toBe('(1 to 50)');
  expect(settingHint(undefined, '', '')).toBe('');
});
