// A lock follows its space (#3388). `cedar` has an own `auth_enabled = false` row from the time it was a different
// space than the locked `Cedar`: that row does not open the space now that the two are one. Somebody who signs in can
// still turn the lock off, and that choice holds.
import { afterAll, expect, test } from 'bun:test';
import { cleanup, dbMod, getSettings, keyOf, login, plantLock, saveSettings, stored, word } from '@tests/_support/old-case-lock-kit.ts';

await plantLock('Cedar', word('cedar-owner'));
dbMod.sqlite.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, 'false', 1)").run(keyOf('cedar', 'auth_enabled'));
afterAll(cleanup);

test('the old lock still stands, under every case of the id', async () => {
  for (const space of ['cedar', 'Cedar']) expect((await getSettings(space)).status).toBe(401);
  expect((await saveSettings('cedar', { authEnabled: false })).status).toBe(401); // nobody lifts it without signing in
  expect((await getSettings('cedar')).status).toBe(401);
});

test('signed in, turning it off holds, and the old rows are left as they are', async () => {
  const { cookie } = await login('cedar', word('cedar-owner'));
  expect((await saveSettings('cedar', { authEnabled: false }, cookie)).body.authEnabled).toBe(false);
  expect((await getSettings('cedar')).status).toBe(200);
  expect(stored(keyOf('Cedar', 'auth_enabled'))).toBe('true');
});
