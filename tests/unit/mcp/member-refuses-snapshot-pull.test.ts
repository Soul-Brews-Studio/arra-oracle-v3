// A member token (even with write scope) cannot pull or create a snapshot: pull replaces the vector store, create packs it.
import { expect, test } from 'bun:test';
import { memberRefusal } from '@/mcp/member-policy.ts';

const write = { authInfo: { clientId: 'member:ann', extra: { tenant: 'default', scope: 'write' } } };
const vault = { name: 'oracle_vault', readOnly: false };

test.each(['snapshot_pull', 'snapshot_create'])('a write-scope member is refused %s', (action) => {
  expect(memberRefusal(write, vault, { action })).toContain('needs the owner');
});
test('the master token and a plain client may pull', () => {
  expect(memberRefusal({ authInfo: { clientId: 'arra-oracle-mcp-http' } }, vault, { action: 'snapshot_pull' })).toBeUndefined();
  expect(memberRefusal(undefined, vault, { action: 'snapshot_create' })).toBeUndefined();
});
