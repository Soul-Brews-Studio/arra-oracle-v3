// #3316 repair: a plugin route may sit at any absolute path (unified-manifest.ts), and plugin routes are answered after the
// SPA middleware. With a token for the default tenant, a no-header GET to such a route is exempt only when the SPA
// itself answers it (the app shell, a real build file). Without a build, or for a path the build does not ship, it is
// checked like any other read: an HTML GET to /feed/latest or a GET to /x/export.json shows the default token.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defaultTenantRefusal } from '@/middleware/default-tenant.ts';

const withBuild = mkdtempSync(path.join(tmpdir(), 'arra-plugin-route-dist-'));
mkdirSync(path.join(withBuild, 'assets'));
for (const file of ['index.html', 'assets/app.js']) writeFileSync(path.join(withBuild, file), 'x');
const noBuild = path.join(withBuild, 'missing');

const saved = { tokens: process.env.ORACLE_TENANT_TOKENS, dist: process.env.ORACLE_FRONTEND_DIST, off: process.env.ORACLE_DISABLE_MIDDLEWARE };
beforeEach(() => { process.env.ORACLE_TENANT_TOKENS = 'default=dtok'; delete process.env.ORACLE_DISABLE_MIDDLEWARE; });
afterEach(() => {
  for (const [key, value] of [['ORACLE_TENANT_TOKENS', saved.tokens], ['ORACLE_FRONTEND_DIST', saved.dist], ['ORACLE_DISABLE_MIDDLEWARE', saved.off]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

const refused = (url: string, headers: Record<string, string> = {}) => defaultTenantRefusal(new Request(`http://local${url}`, { headers }))?.status;

test('no build: an HTML GET to a plugin route outside /api, or a dotted plugin path, needs the default token', () => {
  process.env.ORACLE_FRONTEND_DIST = noBuild;
  expect(refused('/feed/latest', { accept: 'text/html' })).toBe(400);
  expect(refused('/x/export.json')).toBe(400);
  expect(refused('/feed/latest', { accept: 'text/html', 'x-oracle-tenant-token': 'dtok' })).toBeUndefined();
});

test('with a build: a dotted path the build does not ship is checked; the shell and real build files stay open', () => {
  process.env.ORACLE_FRONTEND_DIST = withBuild;
  expect(refused('/x/export.json')).toBe(400);
  expect(refused('/assets/app.js')).toBeUndefined();
  expect(refused('/feed/latest', { accept: 'text/html' })).toBeUndefined(); // the SPA answers it with the shell
});

test('the SPA switched off: nothing is exempt as a Studio page', () => {
  process.env.ORACLE_FRONTEND_DIST = withBuild;
  process.env.ORACLE_DISABLE_MIDDLEWARE = 'spa';
  expect(refused('/feed/latest', { accept: 'text/html' })).toBe(400);
  expect(refused('/assets/app.js')).toBe(400);
});
