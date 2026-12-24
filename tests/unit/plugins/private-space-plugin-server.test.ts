// The server route of an embedder or vector-engine plugin is sent text to embed or search, so a private space is refused it
// before anything is started or sent (#3436). Every other plugin's server route is untouched. Plugin servers stay switched
// off here (the test preload), so a request that gets past the check answers 503 "switched off" and no process starts.
import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { PRIVATE_SPACE_KEYWORD_ONLY } from '@/middleware/private-spaces.ts';
import { SHARED_VECTOR_REFUSED } from '@/vector/shared-vector-guard.ts';

const undo = setEnv({ ORACLE_PRIVATE_SPACES: 'vault-a', ARRA_PLUGIN_SERVERS: 'off' });
afterAll(undo);

const root = tempDir('private-plugin-server-');
const server = { command: 'bun', args: ['server.ts'], autostart: false };
const PLUGINS: Record<string, Record<string, unknown>> = {
  'made-embedder': { embedder: { contract: 1, models: [{ name: 'made', dimensions: 3 }] } },
  'made-engine': { vectorEngines: [{ name: 'made-up-engine' }] },
  'made-declared': { provides: ['vector'] },
  'made-understated': { provides: ['page'], vectorEngines: [{ name: 'other-made-engine' }] },
  'made-notes': { provides: ['page'] },
};
for (const [name, extra] of Object.entries(PLUGINS)) {
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, 'plugin.json'), JSON.stringify({ name, version: '1.0.0', entry: './index.ts', server, ...extra }));
  writeFileSync(join(root, name, 'index.ts'), 'export function noop() { return { ok: true }; }\n');
}
const runtime = await loadUnifiedPlugins({ dirs: [root] });
const app = new Elysia();
for (const route of runtime.routes) app.use(route as any);

async function ask(plugin: string, space?: string) {
  const res = await app.handle(new Request(`http://local/api/plugins/${plugin}/server/embed`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(space ? { 'x-oracle-tenant': space } : {}) },
    body: JSON.stringify({ texts: ['the indigo kite'] }),
  }));
  return { status: res.status, body: await res.json() as { error?: string; code?: string } };
}

test('a private space is refused the server route of an embedder or vector-engine plugin', async () => {
  for (const plugin of ['made-embedder', 'made-engine', 'made-declared', 'made-understated']) {
    const { status, body } = await ask(plugin, 'Vault-A');
    expect([plugin, status, body.code]).toEqual([plugin, 400, SHARED_VECTOR_REFUSED]);
    expect(body.error).toContain(PRIVATE_SPACE_KEYWORD_ONLY);
  }
});

test('other spaces, and every other plugin, go through to the plugin server as before', async () => {
  for (const [plugin, space] of [['made-embedder', 'library'], ['made-engine', undefined], ['made-notes', 'vault-a'], ['made-notes', undefined]] as const) {
    const { status, body } = await ask(plugin, space);
    expect([plugin, space, status]).toEqual([plugin, space, 503]);
    expect(body.error).toContain('switched off');
  }
});
