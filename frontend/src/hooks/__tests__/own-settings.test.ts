/** #3388: a named space keeps its own password and auth switch in Studio, as the server allows; the default space needs an admin. */
import { expect, test } from 'bun:test';
import { canEditOwnSettings } from '../useIsAdmin';

test('a non-admin in a named space sees the password cards', () => {
  expect(canEditOwnSettings(false, 'acme')).toBe(true);
});
test('a non-admin in the default space does not', () => {
  expect(canEditOwnSettings(false, 'default')).toBe(false);
  expect(canEditOwnSettings(false, '')).toBe(false);
  expect(canEditOwnSettings(false, null)).toBe(false);
});
test('an admin always does', () => {
  expect(canEditOwnSettings(true, 'default')).toBe(true);
});
