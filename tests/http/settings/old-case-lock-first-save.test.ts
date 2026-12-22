// The first save of a lock setting makes an inherited lock the space's own (#3388): the values are written under the
// lowercased id's keys, the old-case rows are left as they are and are read no more.
import { afterAll, expect, test } from 'bun:test';
import { cleanup, getSettings, keyOf, login, plantLock, saveSettings, stored, word } from '@tests/_support/old-case-lock-kit.ts';

await plantLock('Cedar', word('cedar-owner'));
afterAll(cleanup);

test('changing the password keeps the lock on and moves nothing', async () => {
  const oldHash = stored(keyOf('Cedar', 'auth_password_hash'));
  const { cookie } = await login('cedar', word('cedar-owner'));
  expect((await saveSettings('cedar', { newPassword: word('cedar-new-2') }, cookie)).status).toBe(400); // the current password is asked for
  const saved = await saveSettings('cedar', { currentPassword: word('cedar-owner'), newPassword: word('cedar-new-2') }, cookie);
  expect(saved.body).toMatchObject({ success: true, authEnabled: true, localBypass: false, hasPassword: true });

  expect(stored(keyOf('cedar', 'auth_enabled'))).toBe('true');
  expect(stored(keyOf('cedar', 'auth_local_bypass'))).toBe('false');
  expect(stored(keyOf('Cedar', 'auth_password_hash'))).toBe(oldHash);
  expect((await getSettings('cedar')).status).toBe(401);
  expect((await login('cedar', word('cedar-owner'))).status).toBe(401);
  expect((await login('cedar', word('cedar-new-2'))).status).toBe(200);
});

test('turning the lock off afterwards is the space\'s own choice and holds', async () => {
  const { cookie } = await login('cedar', word('cedar-new-2'));
  expect((await saveSettings('cedar', { authEnabled: false }, cookie)).body.authEnabled).toBe(false);
  expect((await getSettings('cedar')).status).toBe(200);
  expect(stored(keyOf('Cedar', 'auth_enabled'))).toBe('true');
});
