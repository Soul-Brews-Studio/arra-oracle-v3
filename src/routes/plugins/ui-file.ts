/**
 * GET /api/plugins/:name/ui/:file: a page module from an installed plugin's own folder, for the Studio to import
 * (frontend PluginScene, PluginPage). Decided 2026-12-07 (open question 1 of docs/design/everything-is-a-plugin.md): browser
 * code comes from local plugin dirs only. A plugin in those dirs already runs on the server with full rights, so its
 * module is no new trust level; nothing is fetched from elsewhere, and only files the manifest names in `pages[].mjs`,
 * `pages[].bundle`, `pages[].css` or `ui[]` (modules a page imports beside it, e.g. brain-view's brain-time.mjs), inside the plugin's folder (a symlink
 * out is refused), from a plugin that is on.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { t } from 'elysia';
import { readCatalog } from '@/catalog/catalog.ts';
import { UI_FILE, installedPlugins } from '@/catalog/installed.ts';
import { isContainedPluginPath } from '@/plugins/path-containment.ts';
import { route } from '../route.ts';

const MIME: Record<string, string> = {
  mjs: 'text/javascript; charset=utf-8', js: 'text/javascript; charset=utf-8', wasm: 'application/wasm',
  json: 'application/json; charset=utf-8', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', svg: 'image/svg+xml', css: 'text/css; charset=utf-8',
};

export default route('GET /api/plugins/:name/ui/:file', (app, path) => app.get(path, ({ params, set }) => {
  const notFound = (why: string) => { set.status = 404; return { error: why, name: params.name, file: params.file }; };
  if (!UI_FILE.test(params.file)) { set.status = 400; return { error: 'a UI file is a module, .wasm or asset name (mjs js wasm json png webp jpg svg css), no folders' }; }
  const all = readCatalog();
  const plugin = all.find((p) => p.name === params.name);
  if (!plugin?.uiFiles) return notFound('no installed plugin of that name serves UI files');
  if (!plugin.enabled) return notFound(`plugin ${params.name} is off`);
  // Its own pages, or a wrapper it adds to its base's page chain (extends).
  const url = `/api/plugins/${params.name}/ui/${params.file}`;
  const named = plugin.pages?.some((page) => page.mjs === params.file || page.bundle === params.file || page.css === params.file) || plugin.ui?.includes(params.file)
    || all.some((p) => p.pageChains.some((chain) => chain.modules.some((m) => m.url === url)));
  if (!named) return notFound('the plugin does not name that file in pages[].mjs or ui[]');
  const dir = installedPlugins().find((p) => p.def.name === params.name)?.dir;
  const full = dir ? join(dir, params.file) : '';
  if (!dir || !existsSync(full) || !isContainedPluginPath(dir, full)) return notFound('file not found in the plugin folder');
  // .wasm must be application/wasm or WebAssembly.instantiateStreaming refuses it (the WASM slot, plugin-sdk.md)
  return new Response(Bun.file(full), {
    headers: { 'content-type': MIME[params.file.split('.').pop() ?? ''] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' },
  });
}, {
  params: t.Object({ name: t.String({ minLength: 1 }), file: t.String({ minLength: 1 }) }),
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'A page module from an installed plugin folder (local dirs only)' },
}));
