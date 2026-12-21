// saveSearchAsTrace sends at most MAX_TRACE_HITS results: the server refuses a longer list.
import { expect, test } from 'bun:test';
import { MAX_TRACE_HITS, saveSearchAsTrace } from '../../../api/traces';

test('a long result list is cut to MAX_TRACE_HITS before it is posted', async () => {
  let sent: { results: unknown[] } = { results: [] };
  const fetcher = (async (_url: string, init: RequestInit) => {
    sent = JSON.parse(init.body as string);
    return new Response(JSON.stringify({ trace_id: 'tr-1' }), { status: 201 });
  }) as unknown as typeof fetch;
  const results = Array.from({ length: MAX_TRACE_HITS + 20 }, (_, i) => ({ id: `doc_${i}` }));
  await saveSearchAsTrace('q', results, fetcher);
  expect(sent.results.length).toBe(MAX_TRACE_HITS);
});
