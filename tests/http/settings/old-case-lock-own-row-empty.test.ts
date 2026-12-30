// An own `auth_enabled` row with no value is not the space's choice (#3388): the lock an earlier build saved under
// another case of the id (`Cedar`) still stands in front of `cedar`.
import { afterAll, expect, test } from 'bun:test';
import { cleanup, dbMod, getSettings, keyOf, login, plantLock, word } from '@tests/_support/old-case-lock-kit.ts';

await plantLock('Cedar', word('cedar-owner'));
dbMod.sqlite.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, NULL, 1)').run(keyOf('cedar', 'auth_enabled'));
afterAll(cleanup);

test('the space is still locked, and the old password still signs in', async () => {
  expect((await getSettings('cedar')).status).toBe(401);
  const signedIn = await login('cedar', word('cedar-owner'));
  expect(signedIn.status).toBe(200);
  expect((await getSettings('cedar', signedIn.cookie)).body).toMatchObject({ authEnabled: true, localBypass: false, hasPassword: true });
});
