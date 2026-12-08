// A real createApp for the moved-feature hint (#3135). The MOVED table is empty in production until a mover adds a
// line, so every test injects its own entry with `withMoved` and the real table is put back afterwards.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '@/server.ts';
import type { MovedFeature } from '@/catalog/moved.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

export const ENTRY: Record<string, MovedFeature> = {
  zzmoved: { repo: 'Soul-Brews-Studio/arra-zzmoved', paths: ['/api/zz-moved', '/zz-page'], tools: ['oracle_zz_moved'] },
};

// Host is `local.test`: Elysia's router reads the path from a fixed offset, so a one-letter host 404s.
export function get(app: { handle(r: Request): Promise<Response> | Response }, path: string) {
  return app.handle(new Request(`http://local.test${path}`));
}

/** `withPlugin` mounts a plugin named zzmoved that serves GET /api/zz-moved/live; without it no plugin is loaded. */
export async function movedApp(withPlugin: boolean) {
  const dir = mkdtempSync(join(tmpdir(), 'arra-moved-'));
  if (withPlugin) {
    pluginDir(dir, 'zzmoved', { apiRoutes: [{ path: '/api/zz-moved/live', methods: ['GET'], handler: 'live' }] },
      `export function live() { return { ok: true, body: { from: 'plugin' } }; }\n`);
  }
  const app = createApp({ unifiedPlugins: await loadUnifiedPlugins({ dirs: [dir] }) });
  return { app, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
