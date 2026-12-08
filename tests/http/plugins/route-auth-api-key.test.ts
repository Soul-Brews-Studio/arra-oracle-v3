// #3152: ARRA_API_KEY guards plugin routes the same way (and its own 401 body, not the token one).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { call, canaryApp, clearAuthEnv, restoreAuthEnv } from './route-auth-fixture.ts';

let ctx: Awaited<ReturnType<typeof canaryApp>>;
beforeAll(async () => { ctx = await canaryApp(); });
afterAll(() => ctx.cleanup());
beforeEach(() => { clearAuthEnv(); process.env.ARRA_API_KEY = 'key1'; });
afterEach(restoreAuthEnv);

describe('plugin routes with ARRA_API_KEY set', () => {
  test('GET and POST answer 401 without the key, 200 with it', async () => {
    expect((await call(ctx.app, 'GET', '/api/canary/x')).status).toBe(401);
    expect((await call(ctx.app, 'POST', '/api/canary/x')).status).toBe(401);
    expect((await call(ctx.app, 'GET', '/api/canary/x', { authorization: 'Bearer key1' })).status).toBe(200);
    expect((await call(ctx.app, 'POST', '/api/canary/x', { authorization: 'Bearer key1' })).status).toBe(200);
  });

  test('the 401 matches a core route, missing and invalid', async () => {
    for (const headers of [{}, { authorization: 'Bearer wrong' }]) {
      const core = await call(ctx.app, 'GET', '/api/plugins', headers);
      const plugin = await call(ctx.app, 'GET', '/api/canary/x', headers);
      expect(plugin.status).toBe(401);
      expect(await plugin.text()).toBe(await core.text());
    }
  });
});
