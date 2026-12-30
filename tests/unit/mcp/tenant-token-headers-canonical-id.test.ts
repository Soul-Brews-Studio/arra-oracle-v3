// The MCP proxy sends a space's own token upstream whatever case the call names the space in (#3388): the token map is
// keyed by the lowercased id, so the lookup uses it too and `Blue` never falls through to the `*` token or to none.
import { afterEach, expect, test } from 'bun:test';
import { mcpTenantTokenHeaders } from '@/mcp/tenant.ts';

const saved = { one: process.env.ORACLE_TENANT_TOKEN, map: process.env.ORACLE_TENANT_TOKENS };
const restore = (name: string, value: string | undefined) => { if (value === undefined) delete process.env[name]; else process.env[name] = value; };
afterEach(() => { restore('ORACLE_TENANT_TOKEN', saved.one); restore('ORACLE_TENANT_TOKENS', saved.map); });

const sent = (tenant: string | undefined) => Object.values(mcpTenantTokenHeaders(tenant))[0];

test('Blue, BLUE and " blue " get the entry of blue, not the * entry', () => {
  delete process.env.ORACLE_TENANT_TOKEN;
  process.env.ORACLE_TENANT_TOKENS = 'blue=own-entry,*=star-entry';
  for (const tenant of ['blue', 'Blue', 'BLUE', ' blue ']) expect(sent(tenant)).toBe('own-entry');
  expect(sent('cedar')).toBe('star-entry');
});

test('with no * entry, Blue still gets the entry of blue, and Default the default one', () => {
  delete process.env.ORACLE_TENANT_TOKEN;
  process.env.ORACLE_TENANT_TOKENS = 'Blue=own-entry,default=default-entry';
  expect(sent('Blue')).toBe('own-entry');
  expect(sent('Default')).toBe('default-entry');
  expect(sent(undefined)).toBe('default-entry');
});
