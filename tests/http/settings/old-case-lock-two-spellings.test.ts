// Two old cases of one id that both turned a lock on (#3388): nobody can say whose password is the space's, so the space
// is locked and neither password signs in. The default space takes no lock from a `Default` spelling.
import { afterAll, expect, test } from 'bun:test';
import { cleanup, getSettings, login, plantLock, word } from '@tests/_support/old-case-lock-kit.ts';

await plantLock('Birch', word('birch-first'));
await plantLock('BIRCH', word('birch-second'));
await plantLock('Default', word('default-other'));
afterAll(cleanup);

test('the space is locked and neither old password signs in', async () => {
  expect((await getSettings('birch')).status).toBe(401);
  for (const tried of [word('birch-first'), word('birch-second')]) {
    const refused = await login('birch', tried);
    expect(refused.status).toBe(400); // no password is the space's until an operator saves the lock again
    expect(refused.cookie).toBeUndefined();
  }
});

test('the default space is not locked by a `Default` spelling', async () => {
  for (const space of [undefined, 'default', 'Default']) {
    const seen = await getSettings(space);
    expect(seen.status).toBe(200);
    expect(seen.body).toMatchObject({ authEnabled: false, hasPassword: false, tenantId: 'default' });
  }
});
