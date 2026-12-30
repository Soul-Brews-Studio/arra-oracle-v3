/**
 * #3388: a Studio served from another origin than the box (hosted, or the Vite dev port) is refused every store-wide write as cross-site.
 * The server says so in `storeAdmin` (false) while `isAdmin` stays true for an admin login: the controls follow `storeAdmin` only.
 */
import { beforeEach, expect, test } from 'bun:test';
import { canAdmin, loadIsAdmin, resetIsAdmin } from '../useIsAdmin';

beforeEach(() => resetIsAdmin());

test('an admin whose writes would be refused does not get the controls', () => {
  expect(canAdmin({ isAdmin: true, storeAdmin: false } as any)).toBe(false);
});

test('isAdmin alone (no storeAdmin in the answer) is not enough', () => {
  expect(canAdmin({ isAdmin: true } as any)).toBe(false);
});

test('the hook\'s loader gives false for that answer', async () => {
  expect(await loadIsAdmin({ me: async () => ({ isAdmin: true, storeAdmin: false }) } as any)).toBe(false);
});
