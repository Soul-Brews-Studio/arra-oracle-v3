// GET /api/plugins/:name must never serve a file outside the plugin directory, even when a
// .wasm entry inside it is a symlink pointing out. Covers both layouts the served resolver
// (src/routes/plugins/model.ts resolveWasmPath) reads: flat <name>.wasm and nested <name>/plugin.json.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { createTenantFetch, TENANT_HEADER } from '../../../src/middleware/tenant.ts';
import { createRoutes as createPluginsRouter } from '../../../src/routes/plugins/routes.gen.ts';

const WASM = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
const saved = process.env.ORACLE_PLUGIN_DIR;
const tenant = `tenant-escape-${Date.now()}`;
let tmp = '';
let base = '';
let app: { handle: (request: Request) => Response | Promise<Response> };

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'arra-plugin-escape-'));
  base = join(tmp, 'plugins');
  mkdirSync(base, { recursive: true });
  const outside = join(tmp, 'outside.wasm');
  writeFileSync(outside, 'secret outside the plugin dir');
  writeFileSync(join(base, 'inside.wasm'), WASM);
  symlinkSync(outside, join(base, 'escape.wasm'));
  const nested = join(base, 'nested-escape');
  mkdirSync(nested, { recursive: true });
  writeFileSync(join(nested, 'plugin.json'), JSON.stringify({ name: 'nested-escape', wasm: 'nested-escape.wasm' }));
  symlinkSync(outside, join(nested, 'nested-escape.wasm'));
  const tenantDir = join(tmp, 'tenants', tenant, 'plugins');
  mkdirSync(tenantDir, { recursive: true });
  symlinkSync(outside, join(tenantDir, 'tenant-escape.wasm'));
  process.env.ORACLE_PLUGIN_DIR = base;
  app = new Elysia().use(createPluginsRouter({ dir: base }));
});

afterAll(() => {
  if (saved === undefined) delete process.env.ORACLE_PLUGIN_DIR;
  else process.env.ORACLE_PLUGIN_DIR = saved;
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

const get = (path: string, headers: Record<string, string> = {}) =>
  createTenantFetch((request) => app.handle(request))(new Request(`http://local${path}`, { headers }));

describe('GET /api/plugins/:name symlink escapes', () => {
  test('serves a real flat plugin inside the dir', async () => {
    const res = await get('/api/plugins/inside');
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer()).slice(0, 4)).toEqual(WASM.slice(0, 4));
  });

  test('refuses a flat .wasm symlink that points outside', async () => {
    const res = await get('/api/plugins/escape');
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('secret outside');
  });

  test('refuses a nested plugin whose wasm is a symlink outside', async () => {
    const res = await get('/api/plugins/nested-escape');
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('secret outside');
  });

  test('refuses a symlink escape inside a tenant plugin dir', async () => {
    const res = await get('/api/plugins/tenant-escape', { [TENANT_HEADER]: tenant });
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('secret outside');
  });
});
