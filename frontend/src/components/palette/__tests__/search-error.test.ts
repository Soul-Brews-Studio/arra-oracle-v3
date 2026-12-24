// A 400 from /search has no results array. search() must throw (the palette shows the message), never hand the body back to be mapped.
import { afterEach, expect, test } from 'bun:test';
import { search } from '../../../api/oracle';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('search() rejects on a 400 with the server message', async () => {
  globalThis.fetch = (async () => Response.json({ error: 'model bge-m3 is disabled' }, { status: 400 })) as unknown as typeof fetch;
  const failure = await search('air quality', 'all', 10, 'vector', 'bge-m3').catch((e) => e);
  expect(failure).toBeInstanceOf(Error);
  expect(failure.message).toBe('model bge-m3 is disabled');
});
