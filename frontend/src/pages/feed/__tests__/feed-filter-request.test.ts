// Picking a type in the filter row changes the request: GET /api/list with that type, from the top, in the current Space.
import { afterEach, expect, test } from 'bun:test';
import { setSpace } from '@ui-oracle/shared-ui';
import { loadFeedPage } from '../../../api/feed';
import { nextRequest } from '../feed-model';
import { FIXTURE, fakeServer } from './kit';

// setSpace announces the change on window; there is none here
(globalThis as { window?: unknown }).window ??= { dispatchEvent: () => true };

let server: ReturnType<typeof fakeServer>;
afterEach(() => { server.restore(); setSpace('all'); });

test('Learnings asks /api/list for type=learning at offset 0, even after pages of All were loaded', async () => {
  server = fakeServer([{ results: FIXTURE, total: 3 }]);
  const request = nextRequest({ type: 'all', items: FIXTURE, total: 99 }, { kind: 'pick', type: 'learning' });
  expect(request).toEqual({ type: 'learning', offset: 0 });
  await loadFeedPage(request!.type, request!.offset);
  const url = server.asked[0];
  expect(url.pathname.endsWith('/api/list')).toBe(true);
  expect(url.searchParams.get('type')).toBe('learning');
  expect(url.searchParams.get('offset')).toBe('0');
});

test('All asks type=feed (the types All shows); the current Space rides as ?space=', async () => {
  server = fakeServer([{ results: [], total: 0 }]);
  setSpace('work');
  await loadFeedPage('all', 0);
  expect(server.asked[0].searchParams.get('type')).toBe('feed');
  expect(server.asked[0].searchParams.get('space')).toBe('work');
});

test('a refused request is an error, not an empty feed', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response('no', { status: 503 })) as unknown as typeof fetch;
  server = { asked: [], restore: () => { globalThis.fetch = real; } };
  await expect(loadFeedPage('all', 0)).rejects.toThrow('503');
});
