import { afterAll, describe, expect, test } from 'bun:test';
import { measure } from '../../benchmarks/embedder-compare.ts';

/** A fake contract service: one dimension per distinct word, and a 500 for any request that holds the text "BAD". */
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  async fetch(req) {
    const { pathname } = new URL(req.url);
    if (pathname === '/health') return Response.json({ status: 'ok' });
    if (pathname === '/info') return Response.json({ contract: 1, models: [{ name: 'fake', dimensions: 4 }] });
    const { texts } = await req.json() as { texts: string[] };
    if (texts.some((t) => t.includes('BAD'))) return Response.json({ error: 'embedding inference failed' }, { status: 500 });
    const words = ['alpha', 'beta', 'gamma', 'delta'];
    return Response.json({ embeddings: texts.map((t) => words.map((w) => (t.includes(w) ? 1 : 0.01))), model: 'fake', dimensions: 4 });
  },
});
afterAll(() => server.stop(true));

describe('measure', () => {
  test('a text the service refuses is retried alone, then counted as a miss and named, not hidden', async () => {
    const ids = ['d0', 'd1', 'd2', 'd3'];
    const passages = ['alpha one', 'beta two', 'BAD gamma', 'delta four'];
    const queries = ['alpha', 'beta', 'BAD gamma', 'delta'];
    const result = await measure({ name: 'fake', url: `http://127.0.0.1:${server.port}` }, passages, queries, ids);
    expect(result.reachable).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.failed).toEqual({ passages: ['d2'], queries: ['d2'] });
    expect(result.quality!.ranks).toEqual([1, 1, 4, 1]);
    expect(result.quality!.recallAt1).toBe(0.75);
    expect(result.quality!.top10[2]).toEqual([]);
    expect(result.quality!.top10[0].at(-1)).toBe('d2'); // the missing passage ranks last for everyone
    expect(result.model).toBe('fake');
    expect(result.dimensions).toBe(4);
  });

  test('a service that is down is reported unreachable with the reason, and nothing is measured', async () => {
    const result = await measure({ name: 'down', url: 'http://127.0.0.1:1' }, ['a'], ['a'], ['d0']);
    expect(result.reachable).toBe(false);
    expect(result.quality).toBeUndefined();
  });
});
