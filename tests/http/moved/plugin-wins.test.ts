// #3135: the hint is the last resort. An installed plugin that serves a moved path answers it, and a core route does too.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { withMoved } from '@/catalog/moved.ts';
import { ENTRY, get, movedApp } from './fixture.ts';

let ctx: Awaited<ReturnType<typeof movedApp>>;
beforeAll(async () => { ctx = await movedApp(true); });
afterAll(() => ctx.cleanup());

describe('moved path with something that answers it', () => {
  test('the installed plugin route answers, not the hint', () => withMoved(ENTRY, async () => {
    const res = await get(ctx.app, '/api/zz-moved/live');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ from: 'plugin' });
  }));

  test('a path the plugin does not serve still gets the hint', () => withMoved(ENTRY, async () => {
    const res = await get(ctx.app, '/api/zz-moved/other');
    expect(res.status).toBe(404);
    expect((await res.json() as { error: string }).error).toBe('moved to plugin');
  }));

  test('a core route listed by mistake is never shadowed', () => withMoved({ zzmoved: { ...ENTRY.zzmoved, paths: ['/api/health'] } }, async () => {
    const res = await get(ctx.app, '/api/health');
    expect(res.status).toBe(200);
    expect((await res.json() as { status?: string }).status).toBeDefined();
  }));
});
