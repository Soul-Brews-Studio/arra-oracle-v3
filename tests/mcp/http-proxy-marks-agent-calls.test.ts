import { expect, test } from 'bun:test';
import { proxyToolCall } from '@/mcp/http-proxy.ts';

// An agents-only memory tier (learning, dream) takes new notes from agents and refuses the Studio: the route tells them
// apart by this header, which only the MCP proxy sets (src/routes/learn/tier.ts).
test('the HTTP proxy marks every forwarded call as an agent\'s (x-arra-client: mcp)', async () => {
  const seen: Array<string | null> = [];
  const server = Bun.serve({ port: 0, fetch: (request) => { seen.push(request.headers.get('x-arra-client')); return Response.json({ ok: true }); } });
  try {
    await proxyToolCall(`http://127.0.0.1:${server.port}`, 'oracle_learn', { pattern: 'x', tier: 'learning' });
    await proxyToolCall(`http://127.0.0.1:${server.port}`, 'oracle_search', { query: 'x' });
    expect(seen).toEqual(['mcp', 'mcp']);
  } finally {
    await server.stop();
  }
});
