// #3316: with a token for the default tenant, the requests that read no tenant's notes stay open with no header:
// health, docs, connect, the JSON root, the Studio app shell and its build files. /mcp with a member token or a paired
// oracle's token is pinned elsewhere (src/mcp/tenant.ts) and passes; the master token with no tenant token does not.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defaultTenantRefusal } from '@/middleware/default-tenant.ts';
import { registerPeerToken, resetPeerTokens } from '@/mcp/peer-tokens.ts';
import { mintFor, resetConnectTables } from '@tests/connect/kit';

// A Studio build the SPA middleware serves from: the shell and two of its files.
const dist = mkdtempSync(path.join(tmpdir(), 'arra-open-roots-dist-'));
mkdirSync(path.join(dist, 'assets'));
mkdirSync(path.join(dist, 'plugins'));
for (const file of ['index.html', 'assets/index-abc.js', 'plugins/cube.mjs']) writeFileSync(path.join(dist, file), 'x');

const saved = { tokens: process.env.ORACLE_TENANT_TOKENS, dist: process.env.ORACLE_FRONTEND_DIST };
beforeEach(() => { process.env.ORACLE_TENANT_TOKENS = 'default=default-token'; process.env.ORACLE_FRONTEND_DIST = dist; resetPeerTokens(); });
afterEach(() => {
  resetPeerTokens();
  for (const [key, value] of [['ORACLE_TENANT_TOKENS', saved.tokens], ['ORACLE_FRONTEND_DIST', saved.dist]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

const open = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
  defaultTenantRefusal(new Request(`http://local${path}`, { method, headers })) === null;

test('health, docs, connect, the JSON root and the API root stay open', () => {
  for (const path of ['/api/health', '/api/health/deep', '/api/docs', '/api/connect', '/api/connect/token', '/', '/api']) expect(open(path)).toBe(true);
});

test('the Studio shell and its files stay open; the data it then reads does not', () => {
  expect(open('/settings', { accept: 'text/html' })).toBe(true);
  expect(open('/assets/index-abc.js')).toBe(true);
  expect(open('/plugins/cube.mjs')).toBe(true);
  expect(open('/api/list', { accept: 'text/html' })).toBe(false);
  expect(open('/api/stats')).toBe(false);
  expect(open('/settings', { accept: 'text/html' }, 'POST')).toBe(false);
  expect(open('/some-plugin/route')).toBe(false);
});

test('/mcp: a member or peer token passes, the master token without the tenant token does not', async () => {
  resetConnectTables();
  const member = await mintFor('ann@acme.test', { 'x-oracle-tenant': 'acme' });
  registerPeerToken('neo', 'n'.repeat(40), null);
  expect(open('/mcp', { authorization: `Bearer ${member}` }, 'POST')).toBe(true);
  expect(open('/mcp', { authorization: `Bearer ${'n'.repeat(40)}` }, 'POST')).toBe(true);
  expect(open('/mcp', { authorization: 'Bearer the-master' }, 'POST')).toBe(false);
  expect(open('/mcp', { authorization: 'Bearer the-master', 'x-oracle-tenant-token': 'default-token' }, 'POST')).toBe(true);
});
