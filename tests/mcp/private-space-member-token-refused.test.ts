// A member token pinned to a private space is refused on MCP (#3374).
import { afterEach, expect, test } from 'bun:test';
import { mcpCallTenant } from '@/mcp/tenant.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

let undo = () => {};
afterEach(() => undo());

const asMember = (tenant: string) => ({ authInfo: { clientId: 'member:boss@acme.test', extra: { tenant, scope: 'read' } } });

test('member pinned to relic throws, member pinned to cedar passes', () => {
  undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic' });
  expect(() => mcpCallTenant(asMember('relic'), {})).toThrow('private space');
  expect(mcpCallTenant(asMember('cedar'), {})).toBe('cedar');
});
