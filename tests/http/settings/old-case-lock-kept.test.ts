// A space that turned its sign-in lock on under another case of its id (`Cedar`) is still locked as `cedar` (#3388):
// its settings need a session, nobody sets a new password without one, and the space's own password still signs in.
import { afterAll, expect, test } from 'bun:test';
import { cleanup, getSettings, login, plantLock, saveSettings, word } from '@tests/_support/old-case-lock-kit.ts';

await plantLock('Cedar', word('cedar-owner'));
afterAll(cleanup);

test('settings answer 401 with no session, under every case of the id', async () => {
  for (const space of ['cedar', 'Cedar', 'CEDAR']) {
    const refused = await getSettings(space);
    expect(refused.status).toBe(401);
    expect(refused.body.requiresAuth).toBe(true);
  }
});

test('a new password cannot be set with no session', async () => {
  expect((await saveSettings('cedar', { newPassword: word('somebody-else') })).status).toBe(401);
  expect((await login('cedar', word('somebody-else'))).status).toBe(401);
});

test('the password saved under the old case signs in, and the session reads the settings', async () => {
  const signedIn = await login('cedar', word('cedar-owner'));
  expect(signedIn.status).toBe(200);
  const seen = await getSettings('cedar', signedIn.cookie);
  expect(seen.status).toBe(200);
  expect(seen.body).toMatchObject({ authEnabled: true, localBypass: false, hasPassword: true, tenantId: 'cedar' });
});

test('a space with no old lock stays as it was', async () => {
  expect((await getSettings('maple')).body).toMatchObject({ authEnabled: false, hasPassword: false });
});
