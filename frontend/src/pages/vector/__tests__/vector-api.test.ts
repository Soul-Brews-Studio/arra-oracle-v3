import { afterEach, describe, expect, test } from 'bun:test';
import {
  getIndexModels, getVectorHealth, registerService, setVectorFetch, unregisterService, unwrapEnvelope,
  updateVectorCollection, vectorSearchPath, type VectorFetch,
} from '../../../api/vector';

const calls: Array<{ url: string; init?: RequestInit }> = [];
let prev: VectorFetch | null = null;
function stub(respond: (url: string) => Response) {
  calls.length = 0;
  prev = setVectorFetch(async (url, init) => { calls.push({ url, init }); return respond(url); });
}
afterEach(() => { if (prev) setVectorFetch(prev); prev = null; });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('vector API client', () => {
  test('unwraps the {success,data} envelope, data first', () => {
    expect(unwrapEnvelope({ success: true, data: { a: 1 }, a: 0 })).toMatchObject({ a: 1 });
    expect(unwrapEnvelope({ data: { a: 1 } })).toEqual({ data: { a: 1 } });
  });

  test('calls /api/v1 directly and reads nested data', async () => {
    stub(() => json({ success: true, data: { models: { bge: { collection: 'c', model: 'm', adapter: 'x', count: 4 } } } }));
    await expect(getIndexModels()).resolves.toMatchObject({ models: { bge: { count: 4 } } });
    expect(calls[0].url.endsWith('/api/v1/vector/index/models')).toBe(true);
  });

  test('health 503 still yields the body; other errors throw with the backend message', async () => {
    stub(() => json({ success: false, status: 'down', engines: [{ key: 'a', ok: false }] }, 503));
    await expect(getVectorHealth()).resolves.toMatchObject({ status: 'down' });
    stub(() => json({ success: false, error: 'nope' }, 500));
    await expect(getIndexModels()).rejects.toThrow('/api/v1/vector/index/models returned 500: nope');
  });

  test('collection updates PUT the patch as JSON', async () => {
    stub(() => json({ success: true, data: {} }));
    await updateVectorCollection('qwen3', { primary: true });
    expect(calls[0].url.endsWith('/api/v1/vector/config/qwen3')).toBe(true);
    expect(calls[0].init?.method).toBe('PUT');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ primary: true });
  });

  test('service register POSTs, unregister DELETEs', async () => {
    stub(() => json({ success: true, data: {} }));
    await registerService({ name: 'turbovec', type: 'proxy', endpoint: 'http://127.0.0.1:8787' });
    await unregisterService('turbovec');
    expect(calls.map((c) => [c.url.replace(/^.*\/api\/v1/, ''), c.init?.method])).toEqual([
      ['/vector/services/register', 'POST'],
      ['/vector/services/turbovec', 'DELETE'],
    ]);
  });

  test('search path skips empty params', () => {
    expect(vectorSearchPath({ q: 'oracle memory', limit: 12, model: '' })).toBe('/vector/search?q=oracle+memory&limit=12');
  });
});
