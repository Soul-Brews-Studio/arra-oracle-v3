// What the lists of login-writes.ts keep for the owner, a member with a write token and a paired oracle do not get over /mcp either: every route of the
// lists is walked through the tool map, and a route no tool reaches is named here, so a new tool for it cannot slip by.
import { expect, test } from 'bun:test';
import { proxyRequestForTool } from '@/mcp/http-proxy.ts';
import { memberRefusal, memberSees } from '@/mcp/member-policy.ts';
import { peerRefusal } from '@/mcp/peer-policy.ts';
import { RUNS_OR_SENDS, TOKEN_ONLY } from '@/server/login-writes.ts';
import { routeName, wayOf } from '@/server/token-ways.ts';
import { arraHubToolDef, arraVaultToolDef } from '@/tools/arra.ts';
import { mcpTools } from '@/tools/mcp-manifest.ts';
import { remoteableMcpRestMap } from '@/tools/mcp-rest-map.ts';
import { scanRoutes } from '../../../scripts/gen-routes.ts';

const LIST = [...RUNS_OR_SENDS, ...TOKEN_ONLY];
const listed = (name: string) => LIST.some((route) => route.test(name));
const nameOf = (method: string, path: string) => routeName(new Request(`http://localhost${path}`, { method }));
const tool = (name: string) => mcpTools.find((t) => t.name === name)!;
const member = (scope: 'read' | 'write') => ({ authInfo: { clientId: 'member:ann', extra: { tenant: 'acme', scope } } });
const peer = { authInfo: { clientId: 'peer:white' } };
const refused = (name: string, args: Record<string, unknown>) => [memberRefusal(member('write'), tool(name), args), memberRefusal(member('read'), tool(name), args), peerRefusal(peer, tool(name))].map((said) => typeof said);
const ALL = ['string', 'string', 'string'];

/** Every call of the tool map, each variant too, with something in every argument the path or the variant asks for. */
const CALLS = remoteableMcpRestMap.flatMap((entry) => [undefined, ...(entry.variants ?? [])].map((variant) => {
  const args: Record<string, unknown> = Object.fromEntries([...(entry.pathParams ?? []), ...(variant?.pathParams ?? [])].map((param) => [param, 'zz']));
  if (variant) args[variant.whenArg] = variant.whenValue ?? args[variant.whenArg] ?? 'zz';
  const sent = proxyRequestForTool(entry.name, args)!;
  return { tool: entry.name, args, name: nameOf(sent.method, sent.path) };
}));

/** oracle_vault and oracle_hub send an action to one door; the route each action has beside it. */
const ACTIONS: Record<string, [tool: string, action: string]> = {
  'POST arra/snapshot/zz': ['oracle_vault', 'snapshot_push'], 'POST arra/sync': ['oracle_vault', 'sync'], 'POST arra/share': ['oracle_vault', 'share'],
  'POST arra/join': ['oracle_hub', 'join'], 'POST arra/retire': ['oracle_hub', 'retire'], 'POST arra/hub/invite': ['oracle_hub', 'invite'], 'POST arra/hub/revoke': ['oracle_hub', 'revoke'],
  'POST arra/hubs/leave': ['oracle_hub', 'leave'], 'GET arra/discover': ['oracle_hub', 'discover'],
};
const NO_TOOL = ['POST indexer/reindex', 'POST indexer/start', 'POST indexer/vaults/ingest', 'POST vector/index/start', 'POST vault/sync', 'POST send', 'POST menu/source', 'DELETE menu/source', 'POST menu/reload',
  'POST vector/config/zz/primary', 'POST vector/config/zz', 'DELETE vector/config/zz', 'PATCH vector/config', 'POST vector/collections', 'DELETE vector/collections/zz', 'POST vector/providers/test',
  'POST plugins/indexes', 'PUT plugins/indexes/default', 'DELETE plugins/indexes/zz'];

test('every route of the lists: the tool that reaches it refuses, or no tool does and it is named', () => {
  const routes = [...new Set(scanRoutes().routes.map((r) => nameOf(r.method === 'WS' ? 'GET' : r.method, r.path.replace(/:\w+\??/g, 'zz'))))].filter(listed);
  for (const entry of LIST) expect([String(entry), routes.some((name) => entry.test(name))]).toEqual([String(entry), true]);
  const none: string[] = [];
  for (const name of routes) {
    const calls = CALLS.filter((call) => call.name === name), action = ACTIONS[name];
    if (action) expect([name, refused(action[0], { action: action[1] })]).toEqual([name, ALL]);
    for (const call of calls) expect([name, call.tool, refused(call.tool, call.args)]).toEqual([name, call.tool, ALL]);
    if (!calls.length && !action) none.push(name);
  }
  expect(none.sort()).toEqual([...NO_TOOL].sort());
});

test('oracle_hub: no action for a member, and the tool is not shown; oracle_vault: the reads and nothing else', () => {
  const actions = (def: { inputSchema: unknown }) => (def.inputSchema as { properties: { action: { enum: string[] } } }).properties.action.enum;
  for (const action of [...actions(arraHubToolDef), 'zz-new', undefined, ['hubs']]) expect([action, refused('oracle_hub', { action })]).toEqual([action, ALL]);
  expect([memberSees(member('write'), tool('oracle_hub')), memberSees(undefined, tool('oracle_hub'))]).toEqual([false, true]);
  const open = [...actions(arraVaultToolDef), 'zz-new', undefined].filter((action) => !memberRefusal(member('write'), tool('oracle_vault'), { action }));
  expect(open.sort()).toEqual(['read', 'search', 'snapshot_list']);
});

test('the owner is not refused any of them', () => {
  for (const extra of [undefined, { authInfo: { clientId: 'arra-oracle-mcp-http' } }]) for (const { tool: name, args } of CALLS) expect([name, memberRefusal(extra, tool(name), args), peerRefusal(extra, tool(name))]).toEqual([name, undefined, undefined]);
});

test('a refusal names tools that exist and reach a server', () => {
  const names = scanRoutes().routes.map((r) => nameOf(r.method === 'WS' ? 'GET' : r.method, r.path.replace(/:\w+\??/g, 'zz')));
  const tools = [...new Set(names.map((name) => wayOf(name).tool).filter((name) => name !== undefined))];
  expect(tools.length).toBeGreaterThan(5);
  for (const name of tools) expect([name, !!tool(name), remoteableMcpRestMap.some((entry) => entry.name === name)]).toEqual([name, true, true]);
});
