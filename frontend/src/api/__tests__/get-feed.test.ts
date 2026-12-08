// The feed is a plugin now: Pulse polls /api/feed/ every 3 s, so a server without the plugin must give getFeed a way to say
// "not installed" (404), instead of handing back an error body that Pulse then tried to read events from.
import { afterEach, expect, test } from 'bun:test';
import { FeedNotInstalledError, getFeed } from '../oracle';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const answer = (status: number, body: unknown) => { globalThis.fetch = (async () => Response.json(body, { status })) as unknown as typeof fetch; };

test('a 404 is "the feed plugin is not installed"', async () => {
  answer(404, { error: 'Not Found' });
  await expect(getFeed({ limit: 5 })).rejects.toBeInstanceOf(FeedNotInstalledError);
});

test('another failure is a plain error, never an error body read as a feed', async () => {
  answer(500, { error: 'boom', events: [], total: 0 });
  const failure = await getFeed().catch((e) => e);
  expect(failure).toBeInstanceOf(Error);
  expect(failure).not.toBeInstanceOf(FeedNotInstalledError);
});

test('a 200 is the feed', async () => {
  answer(200, { events: [], total: 0, active_oracles: [] });
  expect(await getFeed()).toEqual({ events: [], total: 0, active_oracles: [] });
});
