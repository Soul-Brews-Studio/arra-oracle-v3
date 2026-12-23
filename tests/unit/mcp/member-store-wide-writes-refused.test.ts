// The plugin set, the search indexes, the MCP tool switch, the menu, the tiers and the content types are store-wide. Over /mcp they run the route files in-process, so the HTTP admin gate
// never sees them: a member token (any scope) and a paired oracle must be refused here, the master token and stdio must not (#3388).
import { expect, test } from 'bun:test';
import { mcpTools } from '@/tools/mcp-manifest.ts';
import { memberRefusal } from '@/mcp/member-policy.ts';
import { peerRefusal } from '@/mcp/peer-policy.ts';

const tool = (name: string) => mcpTools.find((t) => t.name === name)!;
const member = (scope: 'read' | 'write') => ({ authInfo: { clientId: 'member:bob', extra: { tenant: 'acme', scope } } });
const master = { authInfo: { clientId: 'arra-oracle-mcp-http' } };
const peer = { authInfo: { clientId: 'peer:white' } };

const WRITES: Array<[string, Record<string, unknown>]> = [
  ['oracle_plugin_index', { action: 'add', name: 'zz', url: 'https://example.invalid/index.json', tokenEnv: 'ARRA_PLUGIN_INDEX_TOKEN_FLEET' }],
  ['oracle_plugin_index', { action: 'remove', name: 'zz' }],
  ['oracle_plugin_index', { action: 'default', include: false }],
  ['oracle_tools', { action: 'disable', tools: ['oracle_search'] }],
  ['oracle_tools', { action: 'set', tools: [] }],
  ['oracle_plugin_set', { name: 'x', enabled: false }],
  ['oracle_plugin_set', { name: 'x', config: { a: 1 } }],
  ['oracle_plugin_set', { name: 'x', reset: true }],
  ['oracle_plugin_switch', { enabled: false, names: ['x'] }],
  ['oracle_plugin_install', { name: 'x' }],
  ['oracle_plugin_uninstall', { name: 'x' }],
  ['oracle_menu_set', { reset: true }],
  ['oracle_menu_set', { layout: 'header' }],
  ['oracle_tier_set', { key: 'retro', label: 'ZZ' }],
  ['oracle_tier_set', { human_move: true }],
  ['oracle_tier_resolve', { dry_run: false }],
  ['oracle_type_set', { key: 'zz', enabled: false }],
];

for (const [name, args] of WRITES) {
  const label = `${name} ${JSON.stringify(args).slice(0, 40)}`;
  test(`${label}: a member token is refused, read or write scope`, () => {
    for (const scope of ['read', 'write'] as const) expect(memberRefusal(member(scope), tool(name), args)).toContain('master token');
  });
  test(`${label}: a paired oracle is refused`, () => {
    expect(peerRefusal(peer, tool(name))).toBeDefined();
  });
  test(`${label}: master and stdio pass`, () => {
    for (const extra of [master, undefined]) expect(memberRefusal(extra, tool(name), args)).toBeUndefined();
  });
}

test('the read sides stay open to a write-scope member', () => {
  expect(memberRefusal(member('write'), tool('oracle_plugin_index'), { action: 'list' })).toBeUndefined();
  expect(memberRefusal(member('write'), tool('oracle_tools'), { action: 'list' })).toBeUndefined();
  expect(memberRefusal(member('write'), tool('oracle_plugin_set'), { name: 'x' })).toBeUndefined();
  for (const args of [undefined, {}, { dry_run: true }]) expect(memberRefusal(member('write'), tool('oracle_tier_resolve'), args)).toBeUndefined();
});
