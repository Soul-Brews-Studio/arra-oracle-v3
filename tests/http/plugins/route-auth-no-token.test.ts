// #3152: with no token configured plugin routes answer as before; the open health path stays open under a token.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { call, canaryApp, clearAuthEnv, restoreAuthEnv } from './route-auth-fixture.ts';

let ctx: Awaited<ReturnType<typeof canaryApp>>;
beforeAll(async () => { ctx = await canaryApp(); });
afterAll(() => ctx.cleanup());
beforeEach(clearAuthEnv);
afterEach(restoreAuthEnv);

describe('plugin routes without a token', () => {
  test('GET and POST answer 200 with no Authorization header', async () => {
    for (const method of ['GET', 'POST']) {
      const res = await call(ctx.app, method, '/api/canary/x');
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ plugin: 'canary' });
    }
  });

  test('an Authorization header is ignored when no token is set', async () => {
    expect((await call(ctx.app, 'GET', '/api/canary/x', { authorization: 'Bearer anything' })).status).toBe(200);
  });

  test('a core open path stays open when a token is set', async () => {
    process.env.ARRA_API_TOKEN = 'secret';
    expect((await call(ctx.app, 'GET', '/api/health')).status).toBe(200);
  });
});
