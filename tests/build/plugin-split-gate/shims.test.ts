import { describe, expect, test } from 'bun:test';
import { runGate } from '../../../scripts/plugin-split-gate.ts';
import { find, plugin } from './fixture.ts';

const shims = async (urls: string[], tools: string[] = [], manifest?: Record<string, unknown>) =>
  find((await runGate({ dir: plugin({ manifest }), urls, tools })).checks, 'shims');

describe('old URLs', () => {
  test('a concrete URL matches a :param route, with or without a method, and a query string is ignored', async () => {
    expect((await shims(['GET /api/sample/42', '/api/sample?limit=5', 'POST /api/sample/42'])).level).toBe('ok');
  });

  test('a method the route does not declare fails', async () => {
    const c = await shims(['DELETE /api/sample/42']);
    expect(c).toMatchObject({ level: 'fail', detail: 'DELETE /api/sample/42 is not served by any apiRoute' });
  });

  test('a path with another depth or name fails', async () => {
    expect((await shims(['GET /api/sample/42/status'])).level).toBe('fail');
    expect((await shims(['GET /api/other'])).level).toBe('fail');
  });

  test('a route declared ALL serves every method; a route with no methods serves GET only', async () => {
    const all = { apiRoutes: [{ path: '/api/sample', methods: ['ALL'], handler: 'list' }] };
    expect((await shims(['PUT /api/sample'], [], all)).level).toBe('ok');
    const bare = { apiRoutes: [{ path: '/api/sample', handler: 'list' }] };
    expect((await shims(['GET /api/sample'], [], bare)).level).toBe('ok');
    expect((await shims(['POST /api/sample'], [], bare)).level).toBe('fail');
  });

  test('a malformed entry is reported, not silently skipped', async () => {
    expect((await shims(['api/sample'])).detail).toContain('bad URL');
  });
});

describe('old MCP tools', () => {
  test('a declared tool passes, an undeclared one fails', async () => {
    expect((await shims([], ['oracle_sample'])).level).toBe('ok');
    expect(await shims([], ['oracle_thread'])).toMatchObject({ level: 'fail', detail: 'tool oracle_thread is not declared' });
  });

  test('a tool declared with enabled:false is not served', async () => {
    const off = { mcpTools: [{ name: 'oracle_sample', handler: 'sampleTool', description: 'A sample tool for the gate tests.', inputSchema: { type: 'object' }, enabled: false }] };
    expect((await shims([], ['oracle_sample'], off)).level).toBe('fail');
  });
});
