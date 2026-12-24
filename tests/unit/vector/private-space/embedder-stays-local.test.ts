// The private embedder asks one address and follows nothing (#3436). Real loopback servers on free ports.
import { afterEach, expect, test } from 'bun:test';
import { PrivateEmbedder } from '@/vector/private-embedder.ts';
import { fakeEmbedder, MODEL, NO_PROXY_SET, vectorOf } from '@tests/_support/private-store-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

const undo: Array<() => unknown> = [setEnv(NO_PROXY_SET)];
const clean = () => { while (undo.length > 1) undo.pop()!(); };
afterEach(clean);
const server = (...args: Parameters<typeof fakeEmbedder>) => { const made = fakeEmbedder(...args); undo.push(made.stop); return made; };

test('texts go to /api/embed in batches of 16 and come back in order', async () => {
  const local = server();
  const texts = Array.from({ length: 35 }, (_, i) => `made-up note word${i}`);
  expect(await new PrivateEmbedder(local.url, MODEL).embed(texts, 'passage')).toEqual(texts.map((text) => vectorOf(text)));
  expect(local.asked).toEqual(texts);
  expect(local.paths).toEqual(['/api/embed', '/api/embed', '/api/embed']);
});

test('no text, no call', async () => {
  const local = server();
  expect(await new PrivateEmbedder(local.url, MODEL).embed([])).toEqual([]);
  expect(local.paths).toEqual([]);
});

test('the task prompt of the model is added, as for the shared embedder', async () => {
  const local = server();
  await new PrivateEmbedder(local.url, 'embeddinggemma').embed(['amber'], 'query');
  expect(local.asked).toEqual(['task: search result | query: amber']);
});

test.each([301, 302, 303, 307, 308])('a %i redirect is not followed: the other server is never called', async (status) => {
  const elsewhere = server();
  const local = server(() => new Response(null, { status, headers: { location: `${elsewhere.url}/api/embed` } }));
  await expect(new PrivateEmbedder(local.url, MODEL).embed(['amber secret'])).rejects.toThrow('the private embedder did not answer');
  expect(local.asked).toEqual(['amber secret']);
  expect(elsewhere.paths).toEqual([]);
  // The same redirect with fetch's default does arrive, so the line above proves the setting and not a dead server.
  if (status >= 307) {
    await fetch(`${local.url}/api/embed`, { method: 'POST', body: JSON.stringify({ input: ['amber secret'] }) });
    expect(elsewhere.asked).toEqual(['amber secret']);
  }
});
