// #3152: plugin responses carry the security and cache headers core puts on every answer; bodies are untouched.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { call, canaryApp, clearAuthEnv, restoreAuthEnv } from './route-auth-fixture.ts';

let ctx: Awaited<ReturnType<typeof canaryApp>>;
beforeAll(async () => { ctx = await canaryApp(); });
afterAll(() => ctx.cleanup());
beforeEach(clearAuthEnv);
afterEach(restoreAuthEnv);

const EXPECTED = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'x-xss-protection': '0',
  'cache-control': 'no-cache, no-store, must-revalidate',
  'referrer-policy': 'strict-origin-when-cross-origin',
};

describe('plugin response headers', () => {
  test('a 200 from a plugin has every header a core answer has, and its own body', async () => {
    for (const method of ['GET', 'POST']) {
      const res = await call(ctx.app, method, '/api/canary/x');
      expect(res.status).toBe(200);
      for (const [name, value] of Object.entries(EXPECTED)) expect(res.headers.get(name)).toBe(value);
      expect(await res.json()).toEqual({ plugin: 'canary' });
    }
  });

  test('the 405 from a plugin route has them too', async () => {
    const res = await call(ctx.app, 'POST', '/api/canary/only-get');
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toContain('GET');
    for (const [name, value] of Object.entries(EXPECTED)) expect(res.headers.get(name)).toBe(value);
  });

  test('every header on a core answer is on the plugin answer', async () => {
    const core = await call(ctx.app, 'GET', '/api/health');
    const plugin = await call(ctx.app, 'GET', '/api/canary/x');
    for (const name of Object.keys(EXPECTED)) expect(plugin.headers.get(name)).toBe(core.headers.get(name));
  });

  test('ARRA_HSTS=true adds Strict-Transport-Security to plugin answers as it does for core', async () => {
    process.env.ARRA_HSTS = 'true';
    const { app, cleanup } = await canaryApp();
    try {
      const core = await call(app, 'GET', '/api/health');
      const plugin = await call(app, 'GET', '/api/canary/x');
      expect(plugin.headers.get('strict-transport-security')).toBe(core.headers.get('strict-transport-security'));
      expect(plugin.headers.get('strict-transport-security')).toContain('max-age=');
    } finally { cleanup(); }
  });
});
