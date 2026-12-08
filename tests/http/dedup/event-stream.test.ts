// #3156: request dedup buffered every GET body, so a text/event-stream route (the indexer-daemon plugin's /events) held its headers
// back until the stream closed and the client got a 408 after the request timeout. A stream is never buffered.
import { describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { createRequestDedupFetch } from '@/middleware/dedup.ts';

const request = (path: string) => new Request(`http://local${path}`);
const sse = () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('event: hi\ndata: {}\n\n')); } }), { headers: { 'content-type': 'text/event-stream' } });
const within = <T>(work: Promise<T>, ms = 500) => Promise.race([work, Bun.sleep(ms).then(() => 'held back' as const)]);
const gate = () => { let release!: () => void; const promise = new Promise<void>((r) => { release = r; }); return { promise, release }; };

describe('request dedup and event streams', () => {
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

  test('a JSON answer is still coalesced: one handler run for two callers', async () => {
    const block = gate();
    let hits = 0;
    const app = new Elysia().get('/slow', async () => { hits += 1; await block.promise; return { hits }; });
    const dedup = createRequestDedupFetch((req) => app.handle(req));
    const first = dedup(request('/slow?x=1'));
    const second = dedup(request('/slow?x=1'));
    await Bun.sleep(10);
    block.release();
    const [a, b] = await Promise.all([first, second]);
    expect(hits).toBe(1);
    expect(await a.json()).toEqual(await b.json());
  });
});
