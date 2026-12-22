// Two old cases of one id that both turned a lock on (#3388): nobody can say whose password is the space's, so the space
// is locked and neither password signs in. The default space takes no lock from a `Default` spelling.
import { afterAll, expect, test } from 'bun:test';
import { cleanup, getSettings, login, plantLock } from '@tests/_support/old-case-lock-kit.ts';

await plantLock('Birch', 'birch-first-pass');
await plantLock('BIRCH', 'birch-second-pass');
await plantLock('Default', 'default-other-pass');
afterAll(cleanup);

test('the space is locked and neither old password signs in', async () => {
  expect((await getSettings('birch')).status).toBe(401);
  for (const password of ['birch-first-pass', 'birch-second-pass']) {
    const refused = await login('birch', password);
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
