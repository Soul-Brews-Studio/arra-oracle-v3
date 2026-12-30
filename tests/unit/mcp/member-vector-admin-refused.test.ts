// oracle_vector_set and oracle_vector_test change or probe the SHARED store (embedders, collection config): a member token, read or write
// scope, neither sees nor runs them. The master token and stdio (no auth) are unchanged. A paired oracle is refused by peer-policy already.
import { expect, test } from 'bun:test';
import { mcpTools } from '@/tools/mcp-manifest.ts';
import { memberRefusal, memberSees } from '@/mcp/member-policy.ts';
import { peerRefusal } from '@/mcp/peer-policy.ts';

const tool = (name: string) => mcpTools.find((t) => t.name === name)!;
const member = (scope: 'read' | 'write') => ({ authInfo: { clientId: 'member:ann', extra: { tenant: 'acme', scope } } });
const master = { authInfo: { clientId: 'arra-oracle-mcp-http' } };
const peer = { authInfo: { clientId: 'peer:white' } };
const NAMES = ['oracle_vector_set', 'oracle_vector_test'];

test('both tools exist in the registry', () => {
  for (const name of NAMES) expect(tool(name)).toBeDefined();
});

for (const name of NAMES) {
  test(`${name}: a write-scope member does not see it and is refused`, () => {
    expect(memberSees(member('write'), tool(name))).toBe(false);
    expect(memberRefusal(member('write'), tool(name))).toContain('admin only (master token)');
  });

  test(`${name}: a read-scope member does not see it and is refused`, () => {
    expect(memberSees(member('read'), tool(name))).toBe(false);
    expect(memberRefusal(member('read'), tool(name))).toContain('admin only (master token)');
  });

  test(`${name}: master and stdio are unchanged`, () => {
    for (const extra of [master, undefined]) {
      expect(memberSees(extra, tool(name))).toBe(true);
      expect(memberRefusal(extra, tool(name))).toBeUndefined();
    }
  });

  test(`${name}: a paired oracle is refused (no federation interface)`, () => {
    expect(peerRefusal(peer, tool(name))).toBeDefined();
  });
}

test('a write member still sees the other write tools', () => {
  expect(memberSees(member('write'), tool('oracle_learn'))).toBe(true);
});
