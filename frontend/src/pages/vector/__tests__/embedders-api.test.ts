import { afterEach, describe, expect, test } from 'bun:test';
import { getEmbedders, registerEmbedder, setVectorFetch, testEmbedder, unregisterEmbedder, type VectorFetch } from '../../../api/vector';

const calls: Array<{ url: string; init?: RequestInit }> = [];
let prev: VectorFetch | null = null;
function stub(respond: (url: string) => Response) {
  calls.length = 0;
  prev = setVectorFetch(async (url, init) => { calls.push({ url, init }); return respond(url); });
}
afterEach(() => { if (prev) setVectorFetch(prev); prev = null; });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('embedder registry API client', () => {
  test('lists the registered services, and an empty answer is an empty list', async () => {
    stub(() => json({ embedders: [{ name: 'gpu', endpoint: 'http://h:1', enabled: true }], count: 1 }));
    await expect(getEmbedders()).resolves.toEqual([{ name: 'gpu', endpoint: 'http://h:1', enabled: true }]);
    expect(calls[0].url.endsWith('/api/v1/vector/embedders')).toBe(true);
    stub(() => json({}));
    await expect(getEmbedders()).resolves.toEqual([]);
  });

  test('register POSTs name and endpoint; unregister DELETEs the encoded name', async () => {
    stub(() => json({ success: true, embedder: { name: 'embed:x', endpoint: 'http://h:1', enabled: true } }));
    await registerEmbedder({ name: 'embed:x', endpoint: 'http://h:1' });
    expect(calls[0].url.endsWith('/api/v1/vector/embedders/register')).toBe(true);
    expect(calls[0].init?.method).toBe('POST');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ name: 'embed:x', endpoint: 'http://h:1' });
    await unregisterEmbedder('embed:x');
    expect(calls[1].url.endsWith('/api/v1/vector/embedders/embed%3Ax')).toBe(true);
    expect(calls[1].init?.method).toBe('DELETE');
  });

  test('a 503 from test still yields the result body (the reason is in it); a bad register is an error with the server message', async () => {
    stub(() => json({ success: false, reachable: false, error: 'refused' }, 503));
    await expect(testEmbedder('down')).resolves.toMatchObject({ reachable: false, error: 'refused' });
    stub(() => json({ success: false, error: 'endpoint must be an http(s) URL' }, 400));
    await expect(registerEmbedder({ name: 'x', endpoint: 'ftp://h' })).rejects.toThrow('returned 400: endpoint must be an http(s) URL');
  });
});
