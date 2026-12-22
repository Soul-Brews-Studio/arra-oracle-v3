/**
 * One door to a plugin over HTTP: the mount in src/plugins/runtime-routes.ts, which asks the route's owner (is it on now,
 * is it master-only) before the plugin sees the request. This fails when a new way to answer a plugin's request appears
 * beside it: a route the loader builds without an owner, a second place that calls a plugin's app, or a new file that
 * runs a plugin's handler.
 */
import { expect, test } from 'bun:test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { ownerOf } from '@/plugins/route-owner.ts';
import { createUnifiedPluginRouteMount } from '@/plugins/runtime-routes.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const ROOT = join(import.meta.dir, '../..');
const sources = [...new Bun.Glob('src/**/*.ts').scanSync(ROOT)].sort().map((file) => ({ file, text: readFileSync(join(ROOT, file), 'utf8') }));
const filesWith = (pattern: RegExp) => sources.filter(({ text }) => pattern.test(text)).map(({ file }) => file);

test('only the loader builds plugin routes, and only these files run a plugin', () => {
  // Added a file here? It must refuse a plugin that is off (plugin-on.ts) and a caller of a master-only route.
  expect(filesWith(/\b(apiRoute|createUnifiedProxyRoute|unifiedPluginServerRoutes)\(/)).toEqual([
    'src/plugins/proxy-surface.ts', 'src/plugins/unified-invoke.ts', 'src/plugins/unified-loader.ts', 'src/plugins/unified-server.ts',
  ]);
  expect(filesWith(/\bproxyRequestForManifest\(/)).toEqual(['src/plugins/proxy-surface.ts']);
  expect(filesWith(/from '[^']*unified-invoke(\.ts)?'/)).toEqual(['src/plugins/unified-loader.ts']);
  expect(filesWith(/\.callMcpTool\(/)).toEqual(['src/mcp/plugin-tools.ts']);
});

test('only the mount reads the runtime\'s routes and hands a request to one', () => {
  expect(filesWith(/\b(runtime|runtimeRef|unifiedPlugins|current)\??\.routes\b/i)).toEqual(['src/plugins/runtime-routes.ts']);
  const mount = sources.find(({ file }) => file === 'src/plugins/runtime-routes.ts')!.text;
  expect(mount.match(/\.(handle|fetch)\(/g)).toEqual(['.handle(']);
  expect(mount).toMatch(/const refused = pluginAuthFailure\(request, masterOnly\) \?\? \(masterOnly \? masterOnlyFailure\(request, owner\?\.loginReads === true\) : undefined\);\s*if \(refused\) return refused;\s*const run = \(\) => askedBy\(standingOf\(request\), \(\) => app\.handle\(withSpace\(request\)\)\);\s*return withCoreHeaders\(await \(masterOnly && !holdsMasterToken\(request\.headers\) \? inOneSpace\(run\) : run\(\)\)\);/);
});

test('every route the loader pushes has an owner', async () => {
  const loader = sources.find(({ file }) => file === 'src/plugins/unified-loader.ts')!.text;
  expect(loader.match(/\broutes\.push\(/g)?.length).toBe(loader.match(/\broutes\.push\(ownRoute\(/g)?.length);
  const root = tempDir('zz-owners-');
  mkdirSync(join(root, 'zz-all'));
  writeFileSync(join(root, 'zz-all', 'index.ts'), 'export default () => ({ ok: true });\n');
  writeFileSync(join(root, 'zz-all', 'plugin.json'), JSON.stringify({
    name: 'zz-all', version: '1.0.0', entry: './index.ts', api: { path: '/api/zz-all' }, apiRoutes: [{ path: '/api/zz-all/b', methods: ['ALL'] }],
    proxy: [{ path: '/api/zz-all/p', targetEnv: 'ZZ_NONE' }], server: { command: 'bun', autostart: false },
  }));
  const { routes } = await loadUnifiedPlugins({ dirs: [root] });
  expect(routes.length).toBe(4);
  for (const app of routes) expect(ownerOf(app, new Request('http://localhost/api/plugins/zz-all/server/x'))?.plugin).toBe('zz-all');
});

test('a route app that carries no owner is not served', async () => {
  const stray = new Elysia().get('/api/zz-stray', () => 'here');
  const app = new Elysia().use(createUnifiedPluginRouteMount({ current: { routes: [stray] } }));
  expect((await app.handle(new Request('http://localhost/api/zz-stray'))).status).toBe(404);
});

test('the server tells its own MCP tools which runtime to reload', () => {
  // Without this line a switch over /mcp is saved and the plugin's timers and server process run on (src/plugins/served-runtime.ts).
  expect(readFileSync(join(ROOT, 'src/server.ts'), 'utf8')).toMatch(/const runtimeRef = createUnifiedRuntimeRef\(unifiedPlugins\);\s*setServedRuntime\(runtimeRef\);/);
});
