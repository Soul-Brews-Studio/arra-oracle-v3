import { afterEach, expect, test } from 'bun:test';
import { setCollectionEmbedderService, setVectorFetch, type VectorFetch } from '../../../api/vector';
import { embedderChoiceResult } from '../lib/embedderChoice';

const calls: Array<{ url: string; init?: RequestInit }> = [];
let prev: VectorFetch | null = null;
function stub(respond: () => Response) {
  calls.length = 0;
  prev = setVectorFetch(async (url, init) => { calls.push({ url, init }); return respond(); });
}
afterEach(() => { if (prev) setVectorFetch(prev); prev = null; });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

test('choosing a service PUTs { embedderService } to the encoded collection key', async () => {
  stub(() => json({ success: true, reloaded: true }));
  expect(embedderChoiceResult(await setCollectionEmbedderService('bge m3', 'gpu'))).toEqual({ ok: true });
  expect(calls[0].url.endsWith('/api/v1/vector/config/bge%20m3')).toBe(true);
  expect(calls[0].init?.method).toBe('PUT');
  expect(JSON.parse(String(calls[0].init?.body))).toEqual({ embedderService: 'gpu' });
});

test('clearing sends the empty string; a 400 refusal comes back as its server text, not as a wrapped error', async () => {
  stub(() => json({ error: 'embedder service "ghost" is not registered (collection "ok")' }, 400));
  const result = embedderChoiceResult(await setCollectionEmbedderService('ok', ''));
  expect(JSON.parse(String(calls[0].init?.body))).toEqual({ embedderService: '' });
  expect(result).toEqual({ ok: false, message: 'embedder service "ghost" is not registered (collection "ok")' });
});
