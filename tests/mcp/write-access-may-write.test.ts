// mayWrite: a read-only server or a member token with read scope may not write; the master token and write members may.
import { expect, test } from 'bun:test';
import { callerMayWrite, mayWrite, withWriteAccess } from '@/mcp/write-access.ts';

const member = (scope: string) => ({ authInfo: { clientId: 'member:invite:a', extra: { tenant: 'acme', scope } } });

test('who may write', () => {
  expect(mayWrite(false, undefined)).toBe(true);
  expect(mayWrite(true, undefined)).toBe(false);
  expect(mayWrite(false, member('read'))).toBe(false);
  expect(mayWrite(false, member('write'))).toBe(true);
  expect(mayWrite(true, member('write'))).toBe(false);
});

test('callerMayWrite is true outside an MCP call and follows withWriteAccess inside one', () => {
  expect(callerMayWrite()).toBe(true);
  expect(withWriteAccess(false, () => callerMayWrite())).toBe(false);
});
