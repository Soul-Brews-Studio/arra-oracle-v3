// A member token (even with write scope) cannot run oracle_vault share or snapshot_push: they read and send out node-level files.
import { expect, test } from 'bun:test';
import { memberRefusal } from '@/mcp/member-policy.ts';

const write = { authInfo: { clientId: 'member:ann', extra: { tenant: 'default', scope: 'write' } } };
const master = { authInfo: { clientId: 'arra-oracle-mcp-http' } };
const vault = { name: 'oracle_vault', readOnly: false };

test.each(['share', 'sync', 'snapshot_push', 'snapshot_pull', 'snapshot_create', 'zz-new', undefined])('a write-scope member is refused %s', (action) => {
  expect(memberRefusal(write, vault, { action })).toContain('needs the owner');
});
test.each(['search', 'read', 'snapshot_list'])('a write-scope member may still %s', (action) => {
  expect(memberRefusal(write, vault, { action })).toBeUndefined();
});
test('the master token and a plain client may share', () => {
  expect(memberRefusal(master, vault, { action: 'share' })).toBeUndefined();
  expect(memberRefusal(undefined, vault, { action: 'snapshot_push' })).toBeUndefined();
});
