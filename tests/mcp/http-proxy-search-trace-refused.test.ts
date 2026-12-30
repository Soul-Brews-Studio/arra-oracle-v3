// HTTP-proxy mode: a refused save comes back as traceError; a read-only caller makes no save call at all.
import { expect, test } from 'bun:test';
import { proxyToolCall } from '@/mcp/http-proxy.ts';
import { READ_ONLY_TRACE_ERROR, withWriteAccess } from '@/mcp/write-access.ts';

async function withApi(run: (base: string, posts: () => number) => Promise<void>) {
  let posts = 0;
  const server = Bun.serve({ port: 0, fetch: (request) => {
    if (request.method === 'POST') { posts++; return Response.json({ success: false, error: 'needs an id' }, { status: 400 }); }
    return Response.json({ results: [] });
  } });
  try { await run(`http://127.0.0.1:${server.port}`, () => posts); } finally { await server.stop(); }
}

test('the server refusing the save is reported, not swallowed', () => withApi(async (base) => {
  const body = JSON.parse((await proxyToolCall(base, 'oracle_search', { query: 'q', trace: true }))!.content[0].text);
  expect(body.traceError).toBe('needs an id');
  expect(body.traceId).toBeUndefined();
}));

test('read-only: no POST, traceError says why', () => withApi(async (base, posts) => {
  const response = await withWriteAccess(false, () => proxyToolCall(base, 'oracle_search', { query: 'q', trace: true }));
  expect(JSON.parse(response!.content[0].text).traceError).toBe(READ_ONLY_TRACE_ERROR);
  expect(posts()).toBe(0);
}));
