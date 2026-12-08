import { describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import {
  createRequestDedupFetch,
  handleRequestDedup,
  requestDedupKey,
} from '@/middleware/dedup.ts';
import {
  LEGACY_TENANT_HEADER,
  ORG_HEADER,
  TENANT_API_KEY_HEADER,
  TENANT_HEADER,
} from '@/middleware/tenant.ts';

type Gate = { promise: Promise<void>; release: () => void };

function gate(): Gate {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}

async function waitFor(check: () => boolean): Promise<void> {
  for (let i = 0; i < 25; i += 1) {
    if (check()) return;
    await Bun.sleep(1);
  }
  throw new Error('condition was not met');
}

function request(path: string, init: RequestInit = {}): Request {
  return new Request(`http://local${path}`, init);
}

function slowApp(block: Gate, hits: { count: number }) {
  return new Elysia()
    .get('/slow', async ({ request }) => {
      hits.count += 1;
      await block.promise;
      return Response.json({ hit: hits.count, url: request.url }, { headers: { 'x-hit': String(hits.count) } });
    })
    .post('/slow', async () => {
      hits.count += 1;
      await block.promise;
      return Response.json({ hit: hits.count });
    });
}

async function json(res: Response) {
  return await res.json() as Record<string, unknown>;
}

describe('request deduplication middleware', () => {
  test('coalesces duplicate in-flight GET requests to the same URL', async () => {
    const block = gate();
    const hits = { count: 0 };
    const app = slowApp(block, hits);
    const fetchDedup = createRequestDedupFetch((req) => app.handle(req));

    const first = fetchDedup(request('/slow?item=1'));
    await waitFor(() => hits.count === 1);
    const second = fetchDedup(request('/slow?item=1'));
    await Bun.sleep(1);

    expect(hits.count).toBe(1);
    block.release();
    const [a, b] = await Promise.all([first, second]);

    expect(hits.count).toBe(1);
    expect(a.headers.get('x-hit')).toBe('1');
    expect(b.headers.get('x-hit')).toBe('1');
    expect(await json(a)).toEqual(await json(b));
  });

  test('deduplicates only while the first matching request is in flight', async () => {
    let hits = 0;
    const app = new Elysia().get('/fast', () => Response.json({ hit: ++hits }));
    const fetchDedup = createRequestDedupFetch((req) => app.handle(req));

    const first = await fetchDedup(request('/fast'));
    const second = await fetchDedup(request('/fast'));

    expect(await json(first)).toEqual({ hit: 1 });
    expect(await json(second)).toEqual({ hit: 2 });
    expect(hits).toBe(2);
  });

  test('does not coalesce different URLs or unsafe methods', async () => {
    const block = gate();
    const hits = { count: 0 };
    const app = slowApp(block, hits);
    const fetchDedup = createRequestDedupFetch((req) => app.handle(req));

    const first = fetchDedup(request('/slow?item=1'));
    const second = fetchDedup(request('/slow?item=2'));
    const postA = fetchDedup(request('/slow?item=1', { method: 'POST' }));
    const postB = fetchDedup(request('/slow?item=1', { method: 'POST' }));
    await waitFor(() => hits.count === 4);

    block.release();
    await Promise.all([first, second, postA, postB]);

    expect(hits.count).toBe(4);
    expect(requestDedupKey(request('/slow'))).toContain('GET http://local/slow');
    expect(requestDedupKey(request('/slow', { method: 'POST' }))).toBeNull();
  });

  test('keeps response variants isolated by key headers', async () => {
    const block = gate();
    const hits = { count: 0 };
    const app = slowApp(block, hits);
    const fetchDedup = createRequestDedupFetch((req) => app.handle(req));

    const plain = fetchDedup(request('/slow?item=1'));
    const gzip = fetchDedup(request('/slow?item=1', { headers: { 'Accept-Encoding': 'gzip' } }));
    const authorized = fetchDedup(request('/slow?item=1', { headers: { Authorization: 'Bearer one' } }));
    await waitFor(() => hits.count === 3);

    block.release();
    await Promise.all([plain, gzip, authorized]);

    expect(hits.count).toBe(3);
  });

  test('keeps HEAD and GET keys separate for the same URL', async () => {
    const block = gate();
    let hits = 0;
    const fetchDedup = createRequestDedupFetch(async (req) => {
      hits += 1;
      await block.promise;
      return new Response(req.method, { headers: { 'x-method': req.method } });
    });

    const get = fetchDedup(request('/same'));
    const head = fetchDedup(request('/same', { method: 'HEAD' }));
    await waitFor(() => hits === 2);
    block.release();
    const [getRes, headRes] = await Promise.all([get, head]);

    expect(hits).toBe(2);
    expect(getRes.headers.get('x-method')).toBe('GET');
    expect(headRes.headers.get('x-method')).toBe('HEAD');
  });

  test('allows a custom key function to opt out of coalescing', async () => {
    let hits = 0;
    const res = await handleRequestDedup(
      request('/custom'),
      () => Response.json({ hit: ++hits }),
      { key: () => null, store: new Map() },
    );

    expect(await json(res)).toEqual({ hit: 1 });
    expect(hits).toBe(1);
  });

  test('keeps tenant selector variants isolated', async () => {
    const block = gate();
    const hits = { count: 0 };
    const app = slowApp(block, hits);
    const fetchDedup = createRequestDedupFetch((req) => app.handle(req));

    const tenantA = fetchDedup(request('/slow?item=tenant', { headers: { [TENANT_HEADER]: 'tenant-a' } }));
    const tenantB = fetchDedup(request('/slow?item=tenant', { headers: { [TENANT_HEADER]: 'tenant-b' } }));
    const legacyTenant = fetchDedup(request('/slow?item=tenant', { headers: { [LEGACY_TENANT_HEADER]: 'tenant-a' } }));
    const orgTenant = fetchDedup(request('/slow?item=tenant', { headers: { [ORG_HEADER]: 'tenant-a' } }));
    const apiKeyTenant = fetchDedup(request('/slow?item=tenant', { headers: { [TENANT_API_KEY_HEADER]: 'tenant-key' } }));
    await waitFor(() => hits.count === 5);

    block.release();
    await Promise.all([tenantA, tenantB, legacyTenant, orgTenant, apiKeyTenant]);

    expect(hits.count).toBe(5);
  });

  test('coalesces HEAD responses without materializing a body', async () => {
    const block = gate();
    let hits = 0;
    const fetchDedup = createRequestDedupFetch(async () => {
      hits += 1;
      await block.promise;
      return new Response(null, { status: 204, statusText: 'No Content', headers: { 'x-hit': String(hits) } });
    });

    const first = fetchDedup(request('/empty', { method: 'HEAD' }));
    await waitFor(() => hits === 1);
    const second = fetchDedup(request('/empty', { method: 'HEAD' }));
    block.release();
    const [a, b] = await Promise.all([first, second]);

    expect(hits).toBe(1);
    expect(a.status).toBe(204);
    expect(a.statusText).toBe('No Content');
    expect(b.headers.get('x-hit')).toBe('1');
    expect(await a.text()).toBe('');
    expect(await b.text()).toBe('');
  });

  test('clears in-flight entries when the upstream handler fails', async () => {
    const store = new Map();
    let hits = 0;
    const fail = () => {
      hits += 1;
      throw new Error('boom');
    };

    const first = handleRequestDedup(request('/fail'), fail, { store });
    const second = handleRequestDedup(request('/fail'), fail, { store });
    const results = await Promise.allSettled([first, second]);

    expect(results.every((result) => result.status === 'rejected')).toBe(true);
    expect(hits).toBe(1);
    expect(store.size).toBe(0);

    await expect(handleRequestDedup(request('/open', { method: 'POST' }), fail, { store })).rejects.toThrow('boom');
    expect(hits).toBe(2);
  });

  describe('event streams (#3156: the indexer daemon\'s GET /events as a plugin route)', () => {
    const sse = () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('event: hi\ndata: {}\n\n')); } }), { headers: { 'content-type': 'text/event-stream' } });
    const within = <T>(work: Promise<T>, ms = 500) => Promise.race([work, Bun.sleep(ms).then(() => 'held back' as const)]);

    test('an open stream is returned at once, not after it closes', async () => {
      const dedup = createRequestDedupFetch(() => sse());
      const res = await within(dedup(request('/events')));
      expect(res).not.toBe('held back');
      const reader = (res as Response).body!.getReader();
      expect(new TextDecoder().decode((await reader.read()).value)).toBe('event: hi\ndata: {}\n\n');
      await reader.cancel();
    });

    test('two identical in-flight stream requests each get a stream of their own, the handler runs for both', async () => {
      const block = gate();
      let hits = 0;
      const dedup = createRequestDedupFetch(async () => { hits += 1; await block.promise; return sse(); });
      const first = dedup(request('/events'));
      const second = dedup(request('/events'));
      block.release();
      const [a, b] = await Promise.all([first, second]);
      expect(hits).toBe(2);
      expect(a).not.toBe(b);
      for (const res of [a, b]) {
        const reader = res.body!.getReader();
        expect(new TextDecoder().decode((await reader.read()).value)).toContain('event: hi');
        await reader.cancel();
      }
    });

    test('a JSON answer is still coalesced (one handler run for two callers)', async () => {
      const block = gate();
      const hits = { count: 0 };
      const dedup = createRequestDedupFetch((req) => slowApp(block, hits).handle(req));
      const first = dedup(request('/slow?x=1'));
      const second = dedup(request('/slow?x=1'));
      await waitFor(() => hits.count === 1);
      block.release();
      await Promise.all([first, second]);
      expect(hits.count).toBe(1);
    });
  });
});
