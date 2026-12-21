// HTTP-proxy mode: oracle_search trace: true searches with GET /api/search (no trace arg), then saves with POST /api/traces/from-search.
import { expect, test } from 'bun:test';
import { proxyToolCall } from '@/mcp/http-proxy.ts';

test('the save is a second call, and its id comes back as traceId', async () => {
  const seen: Array<{ method: string; path: string; search: string; body?: any }> = [];
  const server = Bun.serve({ port: 0, fetch: async (request) => {
    const url = new URL(request.url);
    const body = request.method === 'POST' ? await request.json() : undefined;
    seen.push({ method: request.method, path: url.pathname, search: url.search, body });
    if (url.pathname === '/api/search') return Response.json({ results: [{ id: 'doc_a', type: 'learning' }], metadata: { project: 'p1' } });
    return Response.json({ success: true, trace_id: 'tr-proxy' }, { status: 201 });
  } });
  try {
    const response = await proxyToolCall(`http://127.0.0.1:${server.port}`, 'oracle_search', { query: 'needle', trace: 'true', sessionId: 's1' });
    const body = JSON.parse(response!.content[0].text);
    expect(body.traceId).toBe('tr-proxy');
    expect(seen.map((call) => `${call.method} ${call.path}`)).toEqual(['GET /api/search', 'POST /api/traces/from-search']);
    expect(seen[0].search).not.toContain('trace');
    expect(seen[1].body).toEqual({ query: 'needle', results: [{ id: 'doc_a', type: 'learning' }], project: 'p1', sessionId: 's1' });
  } finally {
    await server.stop();
  }
});
