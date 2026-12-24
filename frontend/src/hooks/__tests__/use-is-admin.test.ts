/** #3388: Studio asks /api/connect/me once; `storeAdmin` (would a write from this page pass) counts, a failed answer does not. */
import { beforeEach, expect, test } from 'bun:test';
import { canAdmin, loadIsAdmin, resetIsAdmin } from '../useIsAdmin';

beforeEach(() => resetIsAdmin());
const client = (answer: () => Promise<any>) => ({ me: answer }) as any;

test('canAdmin: storeAdmin, for an admin login and for the open-local owner alike', () => {
  expect(canAdmin({ isAdmin: true, storeAdmin: true })).toBe(true);
  expect(canAdmin({ isAdmin: false, storeAdmin: true })).toBe(true);
  expect(canAdmin({ isAdmin: false })).toBe(false);
  expect(canAdmin({ isAdmin: false, storeAdmin: false })).toBe(false);
  expect(canAdmin(null)).toBe(false);
});

test('a person who is not an admin gets false, and /me is asked once', async () => {
  let asked = 0;
  const c = client(async () => { asked++; return { isAdmin: false, storeAdmin: false }; });
  expect(await loadIsAdmin(c)).toBe(false);
  expect(await loadIsAdmin(c)).toBe(false);
  expect(asked).toBe(1);
});

test('an admin gets true; a failed answer is not admin', async () => {
  expect(await loadIsAdmin(client(async () => ({ isAdmin: true, storeAdmin: true })))).toBe(true);
  resetIsAdmin();
  expect(await loadIsAdmin(client(async () => { throw new Error('down'); }))).toBe(false);
});

test('a failed answer is not kept: the next page that asks gets the true one', async () => {
  expect(await loadIsAdmin(client(async () => { throw new Error('restarting'); }))).toBe(false);
  expect(await loadIsAdmin(client(async () => ({ storeAdmin: true })))).toBe(true);
});
