// The hub door is the plugin `hub` (Soul-Brews-Studio/arra-hub, #3140). A core without it answers every one of its nine paths
// with the 404 "moved to plugin" hint, never a 200, with and without a plugin that owns the mesh paths beside it.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { ownRoute } from '@/plugins/route-owner.ts';
import { createApp } from '@/server.ts';

const runtime = (routes: unknown[] = []) => ({ pluginCount: routes.length, routes, mcpTools: [], menu: [], cliSubcommands: [], servers: [],
  callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [], init: async () => {}, reload: async () => {}, stop: async () => {} }) as any;
// What arra-federation does to the shared prefix: its mesh paths, nothing of the door's.
const meshPlugin = () => ownRoute(new Elysia().get('/api/federation/status', () => ({ mesh: true })).get('/api/federation/mesh/nodes', () => ({ mesh: true })),
  () => ({ plugin: 'arra-federation', isOn: () => true, masterOnly: false }));
const NINE = [['GET', '/api/federation/hub'], ['POST', '/api/federation/join'], ['POST', '/api/federation/share'], ['GET', '/api/federation/vault'],
  ['GET', '/api/federation/search?q=a'], ['GET', '/api/federation/doc/x'], ['GET', '/api/federation/snapshots'],
  ['GET', '/api/federation/snapshots/lancedb-m-abcdef0.tar.zst'], ['PUT', '/api/federation/snapshots/lancedb-m-abcdef0.tar.zst']] as const;

const tmp = mkdtempSync(join(tmpdir(), 'hub-door-absent-'));
beforeAll(() => { process.env.ORACLE_DATA_DIR = tmp; delete process.env.ARRA_API_TOKEN; delete process.env.ARRA_API_KEY; });
afterAll(() => { rmSync(tmp, { recursive: true, force: true }); });

for (const [label, make] of [['no plugin', () => runtime()], ['only the mesh plugin', () => runtime([meshPlugin()])]] as const) {
  test(`the nine door paths answer 404 with the moved hint: ${label}`, async () => {
    const app = createApp({ unifiedPlugins: make(), dataDir: tmp, vectorUrl: '' });
    for (const [method, path] of NINE) {
      for (const prefix of ['', '/api/v1'] as const) {
        const res = await app.handle(new Request(new URL(prefix ? path.replace('/api/', `${prefix}/`) : path, 'http://local'), { method, headers: { 'x-arra-peer-ip': '100.64.0.7' }, body: method === 'GET' ? undefined : '{}' }));
        const body = await res.json() as Record<string, unknown>;
        expect([method, path, prefix, res.status, body.plugin, body.repo]).toEqual([method, path, prefix, 404, 'hub', 'Soul-Brews-Studio/arra-hub']);
      }
    }
  });
}

test('the mesh paths are not the door: the mesh plugin still answers them', async () => {
  const app = createApp({ unifiedPlugins: runtime([meshPlugin()]), dataDir: tmp, vectorUrl: '' });
  expect((await app.handle(new Request('http://local/api/federation/status'))).status).toBe(200);
  expect((await app.handle(new Request('http://local/api/federation/mesh/nodes'))).status).toBe(200);
});

test('core mounts nothing of the door under /api/federation', () => {
  const paths = (createApp({ unifiedPlugins: runtime(), dataDir: tmp, vectorUrl: '' }).routes as any[]).filter((r) => r.path.startsWith('/api/federation')).map((r) => `${r.method} ${r.path}`);
  expect(paths).toEqual([]);
});
