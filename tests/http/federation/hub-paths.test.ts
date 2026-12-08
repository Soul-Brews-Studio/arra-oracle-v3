// The hub door shares the `/api/federation` prefix with the four mesh routes that moved to the plugin arra-federation
// (#3138). After the move every hub path answers exactly as it did before: status, body and content type, recorded from
// core before the removal (hub-paths.golden.json). Run on the real app (createApp: every middleware in place), with no
// plugin installed and with a plugin that owns the mesh paths mounted beside it.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { createApp } from '@/server.ts';
import golden from './hub-paths.golden.json';

type Row = { name: string; method: string; path: string; init?: { headers?: Record<string, string>; body?: string }; status: number; text: string; contentType: string };
const rows = golden.rows as Row[];
const tmp = mkdtempSync(join(tmpdir(), 'hub-paths-'));
const runtime = (routes: unknown[] = []) => ({ pluginCount: routes.length, routes, mcpTools: [], menu: [], cliSubcommands: [], servers: [],
  callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [], init: async () => {}, reload: async () => {}, stop: async () => {} }) as any;
// What the plugin does to the prefix: three mesh paths and a register, nothing of the hub's.
const meshPlugin = () => new Elysia().get('/api/federation/status', () => ({ mesh: true })).get('/api/federation/capabilities', () => ({ mesh: true }))
  .get('/api/federation/mesh/nodes', () => ({ mesh: true })).post('/api/federation/mesh/nodes/register', () => ({ mesh: true }));

const norm = (text: string) => text.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<uuid>');
/** A 422's message is core's validation text; compare it without TypeBox's long `errors` array and the random correlation id. */
const strip = (text: string) => {
  try {
    const v = JSON.parse(norm(text));
    if (v?.details?.message) { const m = JSON.parse(v.details.message); delete m.errors; v.details = { message: m }; }
    return JSON.stringify(v);
  } catch { return text; }
};

beforeAll(() => { process.env.ORACLE_DATA_DIR = tmp; delete process.env.ARRA_API_TOKEN; delete process.env.ARRA_API_KEY; });
afterAll(() => { rmSync(tmp, { recursive: true, force: true }); });

for (const [label, make] of [['no plugin', () => runtime()], ['the mesh plugin mounted', () => runtime([meshPlugin()])]] as const) {
  test(`the hub door answers as before: ${label} (${rows.length} requests)`, async () => {
    const app = createApp({ unifiedPlugins: make(), dataDir: tmp, vectorUrl: '' });
    for (const row of rows) {
      const res = await app.handle(new Request(new URL(row.path, 'http://local'), { method: row.method, headers: row.init?.headers, body: row.init?.body }));
      expect([row.name, res.status, strip(await res.text()), res.headers.get('content-type')?.split(';')[0]])
        .toEqual([row.name, row.status, strip(row.text), row.contentType.split(';')[0]]);
    }
  });
}

test('the hub door still has its nine routes under the prefix, and none of the four mesh paths', () => {
  const paths = new Set((createApp({ unifiedPlugins: runtime(), dataDir: tmp, vectorUrl: '' }).routes as any[]).filter((r) => r.path.startsWith('/api/federation/')).map((r) => `${r.method} ${r.path}`));
  expect([...paths].sort()).toEqual([
    'GET /api/federation/doc/:id', 'GET /api/federation/hub', 'GET /api/federation/search', 'GET /api/federation/snapshots',
    'GET /api/federation/snapshots/:file', 'GET /api/federation/vault', 'POST /api/federation/join', 'POST /api/federation/share',
    'PUT /api/federation/snapshots/:file',
  ]);
});
