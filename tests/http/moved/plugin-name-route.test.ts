// #3150: oracle-dig served /api/plugins/oracle-dig itself, a path under core's own GET /api/plugins/:name. With the plugin
// absent that route answers (a 404 "plugin not found"), so the generic not-found hint never runs: get-by-name says where it went.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { get, movedApp } from './fixture.ts';

let ctx: Awaited<ReturnType<typeof movedApp>>;
beforeAll(async () => { ctx = await movedApp(false); });
afterAll(() => ctx.cleanup());

describe('GET /api/plugins/<name> of a moved plugin that is not installed', () => {
  test('oracle-dig answers 404 with the repo and how to install, with and without /api/v1', async () => {
    for (const path of ['/api/plugins/oracle-dig?limit=5', '/api/v1/plugins/oracle-dig']) {
      const res = await get(ctx.app, path);
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject({ error: 'moved to plugin', plugin: 'oracle-dig', repo: 'Soul-Brews-Studio/arra-oracle-dig', install: expect.stringContaining('/api/plugins/install') });
    }
  });

  test('a name that never moved is still the plain "plugin not found"', async () => {
    const res = await get(ctx.app, '/api/plugins/never-moved');
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: 'plugin not found', name: 'never-moved' });
  });
});
