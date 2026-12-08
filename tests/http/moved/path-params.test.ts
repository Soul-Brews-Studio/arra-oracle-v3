// #3142: a moved path may carry a `:param` segment (`/api/session/:id/summary`): it matches any one segment, whole segments only.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { movedFor, withMoved, type MovedFeature } from '@/catalog/moved.ts';
import { movedApp } from './fixture.ts';

const ENTRY: Record<string, MovedFeature> = { zzparam: { repo: 'Soul-Brews-Studio/arra-zzparam', paths: ['/api/zz-one/:id/note'] } };

let ctx: Awaited<ReturnType<typeof movedApp>>;
beforeAll(async () => { ctx = await movedApp(false); });
afterAll(() => ctx.cleanup());

describe('movedFor with a :param segment', () => {
  test('matches any one segment, the path itself and what is below it', () => withMoved(ENTRY, () => {
    for (const path of ['/api/zz-one/7/note', '/api/zz-one/abc-9/note/x', '/api/v1/zz-one/7/note']) expect(movedFor(path)?.plugin).toBe('zzparam');
  }));

  test('does not match a sibling, a shorter path, an empty segment or a longer name', () => withMoved(ENTRY, () => {
    for (const path of ['/api/zz-one/stats', '/api/zz-one/7', '/api/zz-one//note', '/api/zz-one/7/notes', '/api/zz-two/7/note']) expect(movedFor(path)).toBeNull();
  }));

  test('a request over HTTP, any method, gets the 404 hint', () => withMoved(ENTRY, async () => {
    for (const method of ['GET', 'POST']) {
      const res = await ctx.app.handle(new Request('http://local.test/api/zz-one/7/note', { method, ...(method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: '{}' } : {}) }));
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject({ error: 'moved to plugin', plugin: 'zzparam', repo: 'Soul-Brews-Studio/arra-zzparam' });
    }
  }));
});

describe('the sessions entry of the real table', () => {
  test('the four lens routes and the summary route get the hint; /api/session/stats and /api/sessions, still core\'s, do not', () => {
    for (const path of ['/api/lens/status', '/api/lens/sessions', '/api/lens/sessions/abc', '/api/lens/search', '/api/session/abc/summary', '/api/v1/session/abc/summary']) {
      expect(movedFor(path)).toMatchObject({ plugin: 'sessions', repo: 'Soul-Brews-Studio/arra-sessions' });
    }
    for (const path of ['/api/session/stats', '/api/sessions', '/api/session/abc']) expect(movedFor(path)).toBeNull();
  });
});
