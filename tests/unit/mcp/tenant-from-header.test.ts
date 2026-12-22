/** /mcp over HTTP: X-Oracle-Tenant reaches the tool call (it was ignored, so tenants got default rows, #3110). */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mcpCallTenant } from '@/mcp/tenant.ts';

const ENV = ['ORACLE_TENANT_ID', 'ORACLE_TENANT', 'ORACLE_TENANT_TOKENS', 'ORACLE_PRIVATE_SPACES'] as const;
let saved: Array<string | undefined> = [];

beforeEach(() => {
  saved = ENV.map((key) => process.env[key]);
  for (const key of ENV) delete process.env[key];
});

afterEach(() => {
  ENV.forEach((key, i) => {
    if (saved[i] === undefined) delete process.env[key];
    else process.env[key] = saved[i];
  });
});

const fromNeo = { requestInfo: { headers: { 'x-oracle-tenant': 'neo' } } };

test('the request header names the tenant when no tenant arg is given', () => {
  expect(mcpCallTenant(fromNeo, { query: 'x' })).toBe('neo');
});

test('an explicit tenant arg still wins over the header', () => {
  expect(mcpCallTenant(fromNeo, { tenant: 'pulse' })).toBe('pulse');
});

test('no arg and no header: no tenant (unless the env sets one)', () => {
  expect(mcpCallTenant({ requestInfo: { headers: {} } }, {})).toBeUndefined();
});
