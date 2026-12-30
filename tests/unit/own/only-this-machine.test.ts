/** The notes stay on this machine: an embedder somewhere else is not even asked whether it is there. */
import { afterEach, expect, test } from 'bun:test';
import { findEmbedder } from '@/own/meaning.ts';

const before = { fetch: globalThis.fetch, named: process.env.ARRA_EMBEDDERS };
afterEach(() => {
  globalThis.fetch = before.fetch;
  if (before.named === undefined) delete process.env.ARRA_EMBEDDERS; else process.env.ARRA_EMBEDDERS = before.named;
});

test('of two places that are named only the one on this machine is asked', async () => {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string | URL | Request) => {
    asked.push(new URL(url instanceof Request ? url.url : url).hostname);
    return Response.json({ models: [{ name: 'embeddinggemma:made-up' }] });
  }) as typeof fetch;
  process.env.ARRA_EMBEDDERS = 'http://192.0.2.7:11434,http://127.0.0.1:9';
  expect(await findEmbedder()).toEqual({ url: 'http://127.0.0.1:9', model: 'embeddinggemma:made-up' });
  expect([...new Set(asked)]).toEqual(['127.0.0.1']);
});
