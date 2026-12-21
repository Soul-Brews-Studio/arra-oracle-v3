// "Save as trace" posts the query and the raw results to /traces/from-search and hands back the trace id.
import { expect, test } from 'bun:test';
import { saveSearchAsTrace } from '../../../api/traces';

test('posts query and results, returns the trace id', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ success: true, trace_id: 'tr-1' }), { status: 201 });
  }) as unknown as typeof fetch;
  const results = [{ id: 'learning_a', type: 'learning', source_file: 'ψ/a.md', content: 'A' }];
  expect(await saveSearchAsTrace('nothing deleted', results, fetcher)).toBe('tr-1');
  expect(calls[0].url).toEndWith('/traces/from-search');
  expect(calls[0].init.method).toBe('POST');
  expect(JSON.parse(calls[0].init.body as string)).toEqual({ query: 'nothing deleted', results });
});

test('a refused save throws the server message', async () => {
  const fetcher = (async () => new Response(JSON.stringify({ error: 'nope' }), { status: 400 })) as unknown as typeof fetch;
  await expect(saveSearchAsTrace('q', [], fetcher)).rejects.toThrow('nope');
});
