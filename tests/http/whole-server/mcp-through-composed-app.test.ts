// POST /mcp through the WHOLE composed server (createApp, every route mounted), not the MCP route alone: initialize,
// tools/list and one write call (oracle_remember). A hook anywhere in the app that takes the parsed request from Elysia's
// context makes every route parse its request, and /mcp then answers "Parse error" to every client while /api/health
// stays 200. The MCP tests that mount the route alone cannot see that (#3432).
import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

/** The server's master bearer for this run, made here. */
const bearer = `whole-${randomUUID()}`;
const undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: bearer });
afterAll(() => { undo(); restoreEnv(); });

const { createApp } = await import('@/server.ts');
const plugins = { pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
  callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [],
  init: async () => {}, reload: async () => {}, stop: async () => {} } as any;
const app = createApp({ unifiedPlugins: plugins, vectorUrl: '' }) as any;

/** One JSON-RPC message to /mcp as a real client sends it; the answer may come as JSON or as an event stream. */
async function rpc(message: Record<string, unknown>, session?: string): Promise<{ status: number; session: string | null; body: any }> {
  const res: Response = await app.handle(new Request('http://127.0.0.1/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${bearer}`,
      'x-arra-peer-ip': '127.0.0.1', ...(session ? { 'mcp-session-id': session, 'mcp-protocol-version': '2025-03-26' } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', ...message }),
  }));
  const text = await res.text();
  const data = text.split('\n').filter((line) => line.startsWith('data: ')).map((line) => line.slice(6)).at(-1) ?? text;
  return { status: res.status, session: res.headers.get('mcp-session-id'), body: data.trim() ? JSON.parse(data) : null };
}

test('the composed app does not parse every request', () => {
  // Elysia sets this when ANY hook of the app uses the parsed request, in whatever way the hook is written.
  expect(app.inference.body).toBe(false);
});

test('health answers', async () => {
  expect((await app.handle(new Request('http://127.0.0.1/api/health'))).status).toBe(200);
});

test('initialize, tools/list and a write call all answer through the composed server', async () => {
  const init = await rpc({ id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'whole-server', version: '1' } } });
  expect([init.status, init.body?.error], JSON.stringify(init.body)).toEqual([200, undefined]);
  const session = init.session!;
  expect(session).toBeTruthy();
  await rpc({ method: 'notifications/initialized' }, session);
  const listed = await rpc({ id: 2, method: 'tools/list', params: {} }, session);
  const names = (listed.body.result.tools as Array<{ name: string }>).map((tool) => tool.name);
  expect(names).toContain('oracle_search');
  expect(names).toContain('oracle_remember');
  const called = await rpc({ id: 3, method: 'tools/call', params: { name: 'oracle_remember', arguments: { text: 'จำไว้: นกชอบดอกไม้สีฟ้า', said_by: 'ann' } } }, session);
  const saved = { isError: called.body.result.isError, text: called.body.result.content[0].text as string };
  expect(saved.isError, saved.text).toBeUndefined();
  const answer = JSON.parse(saved.text);
  expect([answer.tier, answer.said_by]).toEqual(['memory', 'ann']);
  expect(row(answer.id).tier).toBe('memory');
});

test('a tier edit with a JSON payload still answers (the gate reads its own copy)', async () => {
  const res = await app.handle(new Request('http://127.0.0.1/api/tiers/learning', {
    method: 'PATCH', headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}`, 'x-arra-peer-ip': '127.0.0.1' },
    body: JSON.stringify({ label: 'Learning' }),
  }));
  expect(res.status, await res.clone().text()).toBe(200);
});
