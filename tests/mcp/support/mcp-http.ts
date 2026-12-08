// Streamable HTTP /mcp client helpers for the remote-MCP tests (#3157): one in-process Elysia app, JSON responses.
import { expect } from 'bun:test';
import { Elysia } from 'elysia';
import mcpStreamableRoute, { type McpStreamableRoutesOptions } from '@/routes/mcp/streamable.ts';
import type { ToolGroupConfig } from '@/config/tool-groups.ts';

export const TOKEN = 'mcp-secret';
export const allGroups: ToolGroupConfig = { search: true, knowledge: true, session: true, oracle: true, trace: true, standalone: true };

/** Proxy-mode env (no embedded database, no daemon autostart); restored by the returned function. */
export function proxyEnv(): () => void {
  const saved = { url: process.env.ORACLE_HTTP_URL, auto: process.env.ORACLE_MCP_AUTOSTART_HTTP };
  process.env.ORACLE_HTTP_URL = 'http://127.0.0.1:1';
  process.env.ORACLE_MCP_AUTOSTART_HTTP = '0';
  return () => {
    for (const [key, value] of [['ORACLE_HTTP_URL', saved.url], ['ORACLE_MCP_AUTOSTART_HTTP', saved.auto]] as const) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  };
}

export function mcpApp(options: Partial<McpStreamableRoutesOptions> & { env?: Record<string, string> } = {}) {
  const { env, ...rest } = options;
  return new Elysia().use(mcpStreamableRoute.with({ env: { ORACLE_MCP_HTTP_TOKEN: TOKEN, ...env }, enableJsonResponse: true, toolGroups: allGroups, ...rest }));
}

function post(app: Elysia, body: unknown, sessionId?: string, token = TOKEN) {
  return app.handle(new Request('http://local/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}`,
      ...(sessionId ? { 'mcp-session-id': sessionId, 'mcp-protocol-version': '2025-11-25' } : {}),
    },
    body: JSON.stringify(body),
  }));
}

export async function openSession(app: Elysia, token = TOKEN): Promise<string> {
  const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '0.0.0' } } };
  const res = await post(app, init, undefined, token);
  expect(res.status).toBe(200);
  const sessionId = res.headers.get('mcp-session-id')!;
  expect((await post(app, { jsonrpc: '2.0', method: 'notifications/initialized' }, sessionId, token)).status).toBe(202);
  return sessionId;
}

export async function listNames(app: Elysia, sessionId: string, token = TOKEN): Promise<string[]> {
  const body = await (await post(app, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }, sessionId, token)).json() as any;
  return body.result.tools.map((tool: { name: string }) => tool.name);
}

export async function callTool(app: Elysia, sessionId: string, name: string, args: Record<string, unknown> = {}, token = TOKEN): Promise<{ isError?: boolean; text: string }> {
  const body = await (await post(app, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } }, sessionId, token)).json() as any;
  return { isError: body.result.isError, text: body.result.content[0].text };
}

/** A raw initialize with any bearer, for auth tests: returns the HTTP status. */
export async function initStatus(app: Elysia, token: string): Promise<number> {
  const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '0.0.0' } } };
  return (await post(app, init, undefined, token)).status;
}
