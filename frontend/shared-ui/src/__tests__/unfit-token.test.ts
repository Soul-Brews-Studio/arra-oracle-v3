/** A token with a sign no header can carry, often an invisible one from a copy: sent, it made every request fail before it left, and Studio said that nothing runs here. */
import { expect, test } from 'bun:test';
import { ask, kept, sent, space, TOKEN } from './refusal-env';

const UNFIT = ['made-up\u200b', 'made\u2014up', 'โทเคน', 'made\nup'];

test('a kept one counts as none, so the server is asked and can say what it wants', async () => {
  for (const token of UNFIT) {
    kept.set(TOKEN, token);
    expect([space.canSendToken(token), space.getTenantToken()]).toEqual([false, '']);
    expect((await ask('/api/v1/health')).status).toBe(200);
  }
  expect(sent).toEqual(UNFIT.map(() => ({ tenant: null, token: null })));
});

test('any other one is sent as it is', async () => {
  for (const token of ['made-up', 'made up +/=_~', 'été']) {
    kept.set(TOKEN, token);
    expect([space.canSendToken(token), space.getTenantToken()]).toEqual([true, token]);
    sent.length = 0;
    await ask('/api/v1/health');
    expect(sent).toEqual([{ tenant: null, token }]);
  }
});
