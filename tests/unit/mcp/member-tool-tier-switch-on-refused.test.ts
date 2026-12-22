// A write member may not switch a tool tier back on over MCP (#3432): the in-process routes have no HTTP admin gate.
import { afterAll, expect, test } from 'bun:test';
import { restoreEnv, saveTierList } from '@tests/_support/tier-tool-kit.ts';
import { memberRefusal } from '@/mcp/member-policy.ts';

afterAll(restoreEnv);
const member = { authInfo: { clientId: 'member:ann', extra: { tenant: 'blue', scope: 'write' } } };
const refused = (args: Record<string, unknown>) => memberRefusal(member, { name: 'oracle_tier_set', readOnly: false }, args);

test('enabled:true is refused only for a switched-off tier that has a tool', () => {
  saveTierList((tiers) => tiers.map((t) => (t.key === 'memory' || t.key === 'retro' ? { ...t, enabled: false } : t)));
  expect(refused({ key: 'memory', enabled: true })).toContain('master token');
  expect(refused({ key: 'retro', enabled: true })).toBeUndefined();
  expect(refused({ key: 'memory', enabled: false })).toBeUndefined();
  expect(refused({ key: 'learning', enabled: true })).toBeUndefined();
});
