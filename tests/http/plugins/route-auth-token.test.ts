// #3152: with ARRA_API_TOKEN set, plugin routes answer 401 without it and 200 with it, like core routes.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { call, canaryApp, clearAuthEnv, restoreAuthEnv } from './route-auth-fixture.ts';

let ctx: Awaited<ReturnType<typeof canaryApp>>;
beforeAll(async () => { ctx = await canaryApp(); });
afterAll(() => ctx.cleanup());
beforeEach(() => { clearAuthEnv(); process.env.ARRA_API_TOKEN = 'secret'; });
afterEach(restoreAuthEnv);

describe('plugin routes with ARRA_API_TOKEN set', () => {
  test('GET and POST answer 401 without the token', async () => {
    expect((await call(ctx.app, 'GET', '/api/canary/x')).status).toBe(401);
    expect((await call(ctx.app, 'POST', '/api/canary/x')).status).toBe(401);
  });

  test('a wrong token is 401, the right Bearer token reaches the plugin', async () => {
    expect((await call(ctx.app, 'GET', '/api/canary/x', { authorization: 'Bearer nope' })).status).toBe(401);
    const get = await call(ctx.app, 'GET', '/api/canary/x', { authorization: 'Bearer secret' });
    expect(get.status).toBe(200);
    expect(await get.json()).toEqual({ plugin: 'canary' });
    const post = await call(ctx.app, 'POST', '/api/canary/x', { authorization: 'Bearer secret' });
    expect(post.status).toBe(200);
    expect(await post.json()).toEqual({ plugin: 'canary' });
  });

  test('the 401 is byte-for-byte the one a core route gives', async () => {
    const core = await call(ctx.app, 'GET', '/api/plugins');
    const plugin = await call(ctx.app, 'POST', '/api/canary/x');
    expect(core.status).toBe(401);
    expect(await plugin.text()).toBe(await core.text());
    expect(plugin.headers.get('content-type')).toBe(core.headers.get('content-type'));
  });

  test('a wrong method is 401 too, not a 405 that tells which methods exist', async () => {
    expect((await call(ctx.app, 'POST', '/api/canary/only-get')).status).toBe(401);
    expect((await call(ctx.app, 'POST', '/api/canary/only-get', { authorization: 'Bearer secret' })).status).toBe(405);
  });
});
