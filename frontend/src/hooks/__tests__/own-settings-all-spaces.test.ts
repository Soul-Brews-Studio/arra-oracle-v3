/**
 * #3388: `*` (all spaces) is a read-only view, not a named space. Studio drops it on a write, so POST /api/settings goes to the default
 * space, which needs an admin: the password cards must not show for a non-admin there.
 */
import { expect, test } from 'bun:test';
import { ALL_SPACES } from '@ui-oracle/shared-ui';
import { canEditOwnSettings } from '../useIsAdmin';

test('a non-admin viewing all spaces does not see the password cards', () => {
  expect(ALL_SPACES).toBe('*');
  expect(canEditOwnSettings(false, ALL_SPACES)).toBe(false);
});

test('an admin viewing all spaces still does (the write lands in the default space, which is theirs)', () => {
  expect(canEditOwnSettings(true, ALL_SPACES)).toBe(true);
});
