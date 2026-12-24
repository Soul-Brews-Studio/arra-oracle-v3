// With a private space, a slip in how a call names its space is an error: the note would land in the shared one.
import { afterEach, expect, test } from 'bun:test';
import { createTenantFetch } from '@/middleware/tenant.ts';
import { mcpCallTenant } from '@/mcp/tenant.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

let undo = () => {};
afterEach(() => undo());
const TOKENS = { ORACLE_TENANT_TOKENS: 'relic=relic-secret', ORACLE_TENANT_TOKEN: undefined, ORACLE_TENANT_ID: undefined, ORACLE_TENANT: undefined };
const http = (headers: Record<string, string>) => ({ requestInfo: { headers } });

test('a list, an object, a number, an empty text, two names that differ', () => {
  undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic', ...TOKENS });
  for (const tenantId of [['relic'], { id: 'relic' }, 7, '', '  ', null]) expect(() => mcpCallTenant(undefined, { tenantId })).toThrow('space argument');
  expect(() => mcpCallTenant(undefined, { tenantId: 'blue', tenant: 'relic' })).toThrow('two spaces');
  expect(mcpCallTenant(undefined, { tenantId: 'Blue', tenant: 'blue' })).toBe('blue');
  expect(mcpCallTenant(undefined, {})).toBeUndefined();
});

test('without a private space it is as before', () => {
  undo = setEnv({ ORACLE_PRIVATE_SPACES: undefined, ...TOKENS });
  expect(mcpCallTenant(undefined, { tenantId: ['relic'] })).toBeUndefined();
  expect(mcpCallTenant(undefined, { tenantId: '', tenant: 'blue' })).toBe('blue');
});

test('the token of a private space with an empty name: refused over REST and MCP; an MCP argument may still name it', async () => {
  undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic', ...TOKENS });
  const headers = { 'x-oracle-tenant': '', 'x-oracle-tenant-token': 'relic-secret' };
  expect(() => mcpCallTenant(http(headers), {})).toThrow('names no space');
  expect(mcpCallTenant(http(headers), { tenantId: 'relic' })).toBe('relic');
  const serve = createTenantFetch(() => new Response('ok'));
  const ask = async (url: string, sent: Record<string, string>) => (await serve(new Request(`http://local${url}`, { headers: sent }))).status;
  expect(await ask('/api/learn', headers)).toBe(400);
  expect(await ask('/mcp', headers)).toBe(200); // decided per call, above
  expect(await ask('/api/learn', { ...headers, 'x-oracle-tenant': 'relic' })).toBe(200);
  // Studio keeps one token per server and sends it with every request, also for the list of spaces and with the default space picked.
  for (const page of [{ 'x-requested-with': 'arra-studio' }, { 'sec-fetch-site': 'same-origin' }, { origin: 'http://localhost:3000' }]) expect([page, await ask('/api/tenants', { ...page, 'x-oracle-tenant-token': 'relic-secret' })]).toEqual([page, 200]);
  expect(await ask('/api/learn', {})).toBe(200);
});
