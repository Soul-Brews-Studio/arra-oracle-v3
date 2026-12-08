// #3135: a request for a path that left core, with nothing installed to answer it, says where the feature went.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { withMoved } from '@/catalog/moved.ts';
import { ENTRY, get, movedApp } from './fixture.ts';

let ctx: Awaited<ReturnType<typeof movedApp>>;
beforeAll(async () => { ctx = await movedApp(false); });
afterAll(() => ctx.cleanup());

const HINT = {
  error: 'moved to plugin',
  plugin: 'zzmoved',
  repo: 'Soul-Brews-Studio/arra-zzmoved',
  install: expect.stringContaining('/api/plugins/install'),
};

describe('moved path, plugin not installed', () => {
  test('an exact path answers 404 with the plugin, repo and how to install', () => withMoved(ENTRY, async () => {
    const res = await get(ctx.app, '/api/zz-moved');
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject(HINT);
  }));

  test('a sub-path and the /api/v1 form answer the same hint', () => withMoved(ENTRY, async () => {
    for (const path of ['/api/zz-moved/threads/7?x=1', '/api/v1/zz-moved/threads']) {
      const res = await get(ctx.app, path);
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject(HINT);
    }
  }));

  test('the install text names the repo', () => withMoved(ENTRY, async () => {
    const body = await (await get(ctx.app, '/api/zz-moved')).json() as { install: string };
    expect(body.install).toContain('Soul-Brews-Studio/arra-zzmoved');
  }));

  test('only whole segments match: /api/zz-moved-other is a plain 404', () => withMoved(ENTRY, async () => {
    const res = await get(ctx.app, '/api/zz-moved-other');
    expect(res.status).toBe(404);
    expect((await res.json() as { error: string }).error).toBe('Not Found');
  }));
});
