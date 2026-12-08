import { describe, expect, test } from 'bun:test';
import { proxyRequestForTool } from '@/mcp/http-proxy.ts';
import { mcpRestMap, remoteableMcpRestMap } from '@/tools/mcp-rest-map.ts';

const sampleArgs: Record<string, unknown> = {
  query: 'needle',
  file: 'a.md',
  id: 'oracle-main',
  type: 'note',
  limit: 2,
  offset: false,
  message: 'hello',
  threadId: 'thread-1',
  // the session corpus tools take a sessionId path param (mcp-rest-map.ts)
  sessionId: 'sess-1',
  status: 'open',
  traceId: 'trace-1',
  prevTraceId: 'trace-0',
  nextTraceId: 'trace-1',
  direction: 'forward',
  // the vector config tools take a collection, the plugin settings tool a plugin name (mcp-rest-map.ts)
  collection: 'oracle_knowledge_bge_m3',
  name: 'brain-view',
  // the memory tier tools take a tier (docs) and a key (set) path param (mcp-rest-map.ts)
  tier: 'retro',
  key: 'retro',
};

describe('HTTP proxy MCP REST map', () => {
  test('builds a proxy request for every remoteable pure-map entry', () => {
    const requests = remoteableMcpRestMap.map((entry) => [entry.name, proxyRequestForTool(entry.name, sampleArgs)] as const);

    expect(requests).not.toContainEqual(expect.arrayContaining([expect.any(String), null]));
    expect(Object.fromEntries(requests)).toMatchObject({
      oracle_search: { method: 'GET', path: '/api/search', query: { q: 'needle' } },
      oracle_trace_distill: { method: 'POST', path: '/api/traces/trace-1/distill' },
      oracle_session_get: { method: 'GET', path: '/api/lens/sessions/sess-1' },
      oracle_session_summarize: { method: 'POST', path: '/api/session/sess-1/summary' },
    });
  });

  test('the forum tools left the map with the arra-forum plugin: a plugin tool is never proxied by name (#3148)', () => {
    const names = mcpRestMap.map((entry) => entry.name);
    for (const gone of ['oracle_thread', 'oracle_threads', 'oracle_thread_read', 'oracle_thread_update']) {
      expect(names).not.toContain(gone);
      expect(proxyRequestForTool(gone, sampleArgs)).toBeNull();
    }
  });

  test('does not proxy local-only pure-map entries', () => {
    const localOnly = mcpRestMap.filter((entry) => !entry.remoteable).map((entry) => entry.name);

    expect(localOnly).toContain('oracle_mcp_call');
    for (const name of localOnly) expect(proxyRequestForTool(name, sampleArgs)).toBeNull();
  });
});
