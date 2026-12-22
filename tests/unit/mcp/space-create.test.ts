// #3388: a member token of a space this server does not know runs no tool that writes; everyone else is not decided here.
import { expect, test } from 'bun:test';
import { memberSpaceReason } from '@/mcp/space-create.ts';

const member = (tenant: string) => ({ authInfo: { clientId: 'member:ann@acme.test', extra: { tenant, scope: 'write' } } });
const reason = (space: string | undefined) => (space === 'cedar' || space === 'default' ? null : `space "${space}" does not exist`);

test('a member of a known space, or of default, has no refusal', () => {
  expect(memberSpaceReason(member('cedar'), reason)).toBeNull();
  expect(memberSpaceReason(member('default'), reason)).toBeNull();
});

test('a member of an unknown space is refused with the reason', () => {
  expect(memberSpaceReason(member('ghost'), reason)).toBe('space "ghost" does not exist');
});

test('the master token, a paired oracle and stdio are not members: not decided here', () => {
  for (const extra of [undefined, { authInfo: { clientId: 'arra-oracle-mcp-http' } }, { authInfo: { clientId: 'peer:white' } }]) {
    expect(memberSpaceReason(extra, reason)).toBeNull();
  }
});
