// Over stdio a private space opens only for a process handed ORACLE_TENANT_TOKEN explicitly (#3374).
import { afterEach, expect, test } from 'bun:test';
import { mcpCallTenant } from '@/mcp/tenant.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

let undo = () => {};
afterEach(() => undo());

test('argument or ORACLE_TENANT_ID naming relic: refused without ORACLE_TENANT_TOKEN, open with the right one', () => {
  undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic', ORACLE_TENANT_TOKENS: 'relic=relic-secret', ORACLE_TENANT_TOKEN: undefined, ORACLE_TENANT_ID: undefined, ORACLE_TENANT: undefined });
  expect(() => mcpCallTenant(undefined, { tenantId: 'relic' })).toThrow('ORACLE_TENANT_TOKEN');
  process.env.ORACLE_TENANT_ID = 'relic';
  expect(() => mcpCallTenant(undefined, {})).toThrow('ORACLE_TENANT_TOKEN');
  process.env.ORACLE_TENANT_TOKEN = 'wrong';
  expect(() => mcpCallTenant(undefined, {})).toThrow('invalid tenant token');
  process.env.ORACLE_TENANT_TOKEN = 'relic-secret';
  expect(mcpCallTenant(undefined, {})).toBe('relic');
  expect(mcpCallTenant(undefined, { tenantId: 'cedar' })).toBe('cedar');
});
