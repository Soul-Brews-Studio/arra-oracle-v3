// A real createApp with one fixture plugin (GET + POST /api/canary/x) so the auth and header checks run through the
// same hook chain the server uses. Plugin routes used to skip it (#3152). Host is `local.test`: Elysia's router reads
// the path from a fixed offset, so a one-letter host 404s.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '@/server.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const ENV = ['ARRA_API_TOKEN', 'ARRA_API_KEY', 'ARRA_HSTS'] as const;
const saved: Record<string, string | undefined> = {};

export function clearAuthEnv() {
  for (const name of ENV) { saved[name] = process.env[name]; delete process.env[name]; }
}
export function restoreAuthEnv() {
  for (const name of ENV) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; }
}

export async function canaryApp() {
  const dir = mkdtempSync(join(tmpdir(), 'arra-route-auth-'));
  pluginDir(dir, 'canary', {
    apiRoutes: [
      { path: '/api/canary/x', methods: ['GET', 'POST'], handler: 'hello' },
      { path: '/api/canary/only-get', methods: ['GET'], handler: 'hello' },
    ],
  }, `export function hello(ctx) { return { ok: true, body: { plugin: ctx.plugin } }; }\n`);
  const app = createApp({ unifiedPlugins: await loadUnifiedPlugins({ dirs: [dir] }) });
  return { app, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

export function call(app: { handle(r: Request): Promise<Response> | Response }, method: string, path: string, headers: Record<string, string> = {}) {
  return app.handle(new Request(`http://local.test${path}`, { method, headers, body: method === 'POST' ? '{}' : undefined }));
}
