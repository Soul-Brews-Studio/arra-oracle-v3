/** A tool whose route is a PUT reaches the backend as a PUT (workers/mcp passes the method of the map on). */
import { expect, test } from 'bun:test';
import { proxyRequestFromEntry, workerMcpToolEntries } from '../../workers/mcp/src/tools.ts';
import { oracleProxyTool } from '../../workers/mcp/src/proxy.ts';

const puts = workerMcpToolEntries.filter((entry) => entry.method === 'PUT');

test('each PUT tool of the map is sent as PUT, to its path', async () => {
  expect(puts.length).toBeGreaterThan(0);
  for (const entry of puts) {
    const input = Object.fromEntries((entry.pathParams ?? []).map((name) => [name, 'made-up']));
    const sent: string[] = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      sent.push(`${init?.method} ${new URL(url).pathname}`);
      return new Response('{}');
    }) as typeof fetch;
    await oracleProxyTool({ ORACLE_ORIGIN_URL: 'http://backend.test' }, proxyRequestFromEntry(entry, input)!, fetcher);
    expect(sent).toEqual([`PUT ${entry.path.replace(/:\w+\??/g, 'made-up')}`]);
  }
});
