// mcp-rest-map: oracle_search's GET /api/search never carries trace or sessionId (a GET does not write; the save is its own POST).
import { expect, test } from 'bun:test';
import { proxyRequestForTool } from '@/mcp/http-proxy.ts';

test('trace and sessionId stay out of the search query', () => {
  const request = proxyRequestForTool('oracle_search', { query: 'q', trace: true, sessionId: 's1' });
  expect(request?.method).toBe('GET');
  expect(request?.path).toBe('/api/search');
  expect(Object.keys(request?.query ?? {})).toEqual(['q']);
});
