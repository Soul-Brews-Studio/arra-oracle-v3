// A plugin's own fixed path must beat a server route that only matches through a :param.
// GET /api/plugins/:name (the wasm route) used to swallow GET /api/plugins/oracle-dig, so the
// Oracle Dig page got "plugin not found" from a plugin that was loaded and enabled.
import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { loadUnifiedPlugins } from '../../src/plugins/unified-loader.ts';
import { createUnifiedPluginRouteMount, createUnifiedRuntimeRef } from '../../src/plugins/runtime-routes.ts';
import { pluginDir } from './_fixtures.ts';

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function appWithPlugin(paths: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'arra-route-precedence-'));
  temps.push(dir);
  pluginDir(dir, 'probe', {
    apiRoutes: paths.map((path) => ({ path, methods: ['GET'], handler: 'hello' })),
  }, `export function hello(ctx) { return { ok: true, body: { plugin: ctx.plugin } }; }\n`);
  const runtime = await loadUnifiedPlugins({ dirs: [dir] });
  const app = new Elysia()
    .get('/api/core', () => ({ source: 'core' }))
    .get('/api/plugins/:name', ({ params }) => ({ source: 'wasm-route', name: params.name }));
  app.use(createUnifiedPluginRouteMount(createUnifiedRuntimeRef(runtime), { localRoutes: () => app.routes }));
  return app;
}

async function body(app: Elysia, path: string) {
  return (await app.handle(new Request(`http://local${path}`))).json();
}

describe('plugin route vs server route precedence', () => {
  test('a plugin fixed path beats the server :param route', async () => {
    const app = await appWithPlugin(['/api/plugins/probe']);
    expect(await body(app, '/api/plugins/probe')).toEqual({ plugin: 'probe' });
    // Any other name still reaches the server route.
    expect(await body(app, '/api/plugins/other')).toEqual({ source: 'wasm-route', name: 'other' });
  });

  test('a server fixed path still beats a plugin that registers the same path', async () => {
    const app = await appWithPlugin(['/api/core']);
    expect(await body(app, '/api/core')).toEqual({ source: 'core' });
  });

  test('a plugin :param path does not beat a server :param path', async () => {
    const app = await appWithPlugin(['/api/plugins/:id']);
    expect(await body(app, '/api/plugins/x')).toEqual({ source: 'wasm-route', name: 'x' });
  });
});
