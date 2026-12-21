// "Load more" asks for the entries after the ones drawn, and the button is there only while some are missing.
import { afterEach, expect, test } from 'bun:test';
import { loadFeedPage } from '../../../api/feed';
import { appendPage, nextRequest } from '../feed-model';
import { FIXTURE, drawFeed, fakeServer, note } from './kit';

let server: ReturnType<typeof fakeServer>;
afterEach(() => server.restore());

test('Load more requests the next page: same type, offset = how many are drawn', async () => {
  const older = [note('d', 'learning', 'Older learning'), note('e', 'learning', 'Even older')];
  server = fakeServer([{ results: older, total: 5 }]);
  const request = nextRequest({ type: 'learning', items: FIXTURE, total: 5 }, { kind: 'more' });
  expect(request).toEqual({ type: 'learning', offset: 3 });
  const page = await loadFeedPage(request!.type, request!.offset);
  expect(server.asked[0].searchParams.get('type')).toBe('learning');
  expect(server.asked[0].searchParams.get('offset')).toBe('3');
  const all = appendPage(FIXTURE, page.results);
  expect(all.map((d) => d.id)).toEqual(['b-new', 'a-mid', 'c-old', 'd', 'e']);
});

test('nothing is requested once every entry is drawn, and the button is gone', () => {
  server = fakeServer([]);
  expect(nextRequest({ type: 'all', items: FIXTURE, total: 3 }, { kind: 'more' })).toBeNull();
  expect(drawFeed({ total: 3 })).not.toContain('Load more');
  expect(drawFeed({ total: 8 })).toContain('Load more');
});

test('an entry that comes twice (the feed moved while reading) is drawn once', () => {
  server = fakeServer([]);
  expect(appendPage(FIXTURE, [FIXTURE[2], note('f', 'retro', 'New')]).map((d) => d.id)).toEqual(['b-new', 'a-mid', 'c-old', 'f']);
});
