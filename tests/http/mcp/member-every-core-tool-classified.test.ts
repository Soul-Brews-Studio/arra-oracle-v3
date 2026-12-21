// A read-scope member token is decided by the tool's own `readOnly` flag. This is the one place that says every core tool has an answer, so a new
// tool cannot be added without being classified (an undefined flag would read as "write" and a reader would never see the tool).
import { expect, test } from 'bun:test';
import { mcpTools } from '@/tools/mcp-manifest.ts';
import { memberRefusal, memberSees } from '@/mcp/member-policy.ts';

test('every registered core tool is explicitly read-only or not', () => {
  expect(mcpTools.length).toBeGreaterThan(30);
  const unclassified = mcpTools.filter((tool) => typeof tool.readOnly !== 'boolean').map((tool) => tool.name);
  expect(unclassified).toEqual([]);
});

test('the known read tools are read-only and the known write tools are not', () => {
  const flag = (name: string) => mcpTools.find((tool) => tool.name === name)?.readOnly;
  for (const name of ['oracle_search', 'oracle_read', 'oracle_list', 'oracle_stats', 'oracle_concepts']) expect([name, flag(name)]).toEqual([name, true]);
  for (const name of ['oracle_learn', 'oracle_supersede', 'oracle_tier_set', 'oracle_plugin_install', 'oracle_mcp_call']) expect([name, flag(name)]).toEqual([name, false]);
});

test('the policy follows the flag: read scope sees read tools only; write scope and non-members see all', () => {
  const read = { authInfo: { clientId: 'member:ann', extra: { tenant: 'default', scope: 'read' } } };
  const write = { authInfo: { clientId: 'member:ann', extra: { tenant: 'default', scope: 'write' } } };
  const master = { authInfo: { clientId: 'arra-oracle-mcp-http' } };
  const reader = { name: 'r', readOnly: true }, writer = { name: 'w', readOnly: false }, unmarked = { name: 'u', readOnly: undefined };
  expect([memberSees(read, reader), memberSees(read, writer), memberSees(read, unmarked)]).toEqual([true, false, false]);
  expect([memberSees(write, writer), memberSees(master, writer), memberSees(undefined, writer)]).toEqual([true, true, true]);
  expect(memberRefusal(read, writer)).toContain('"w" changes data');
  expect(memberRefusal(read, reader)).toBeUndefined();
});
