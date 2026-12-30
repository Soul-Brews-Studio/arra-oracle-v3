// A member token minted under another case of a space id is not carried over to the space (#3388): that spelling was a
// separate space outside the real one's token rule, so the token is refused. A token of the space itself still pins to it.
import { expect, test } from 'bun:test';
import { mcpCallTenant } from '@/mcp/tenant.ts';

const member = (tenant: string) => ({ authInfo: { clientId: 'member:ann@acme.test', extra: { tenant, scope: 'read' } } }) as never;

test('a token stored for Blue is refused', () => {
  expect(() => mcpCallTenant(member('Blue'), {})).toThrow('connect again');
});

test('a token stored for blue is pinned to blue, whatever the call names', () => {
  expect(mcpCallTenant(member('blue'), { tenant: 'cedar' })).toBe('blue');
});
