// Route clusters as extensions (design phase 6): the registry mounts them (the forum, feed and schedule left for plugins).
// Switched off, their paths answer 404 like any unknown path; the rest of the API is untouched.
import { afterEach, expect, test } from 'bun:test';
import { BUILTIN_EXTENSIONS, setExtensionsForTests } from '@/extensions/index.ts';
import { createExtensionRegistry } from '@/extensions/registry.ts';
import { EXTENSION_ROUTES } from '@/extensions/routes.ts';
import { createApp } from '@/server.ts';

const runtime = () => ({ pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
  callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [],
  init: async () => {}, reload: async () => {}, stop: async () => {} }) as any;
afterEach(() => setExtensionsForTests(null));

const paths = (env: Record<string, string>) => {
  setExtensionsForTests(createExtensionRegistry(BUILTIN_EXTENSIONS, env, { warn: () => {} }));
  return new Set(createApp({ unifiedPlugins: runtime() }).routes.map((r: any) => `${r.method} ${r.path}`));
};

test('on: the clusters are mounted, and the forum, feed and schedule are not core routes any more (they are plugins)', () => {
  const on = paths({});
  expect(on.has('GET /api/health')).toBe(true);
  expect(on.has('GET /api/schedule')).toBe(false);
  expect(on.has('GET /api/feed/')).toBe(false);
  expect([...on].filter((p) => /\/api\/threads?(\/|$)/.test(p))).toEqual([]); // arra-forum (#3148)
});

test('every route extension, switched off alone, takes away only its own routes', () => {
  const all = paths({});
  const owned = new Map<string, string[]>();
  for (const e of BUILTIN_EXTENSIONS.filter((x) => EXTENSION_ROUTES[x.name])) {
    const off = paths({ ORACLE_DISABLE_EXTENSION: e.name });
    const gone = [...all].filter((p) => !off.has(p));
    expect([e.name, gone.length > 0]).toEqual([e.name, true]);
    expect([...off].every((p) => all.has(p))).toBe(true);
    for (const p of gone) { expect([p, owned.get(p)]).toEqual([p, undefined]); owned.set(p, [e.name]); }
  }
});

test('federation moved to the plugin arra-federation (#3138): the old switch does nothing, and the hub door under the same prefix left for the plugin hub (#3140)', async () => {
  for (const env of [{}, { ORACLE_ENABLED_PLUGINS: 'federation' }]) {
    const mounted = paths(env);
    expect(mounted.has('GET /api/federation/status')).toBe(false);
    expect(mounted.has('POST /api/federation/mesh/nodes/register')).toBe(false);
    expect(mounted.has('GET /api/federation/hub')).toBe(false);
    expect(BUILTIN_EXTENSIONS.some((e) => e.name === 'federation')).toBe(false);
  }
  const res = await createApp({ unifiedPlugins: runtime() }).handle(new Request('http://127.0.0.1/api/federation/status'));
  expect(res.status).toBe(404);
});

test('route factories come only from the server-side map, and name real extensions', () => {
  expect(Object.keys(EXTENSION_ROUTES).every((n) => BUILTIN_EXTENSIONS.some((e) => e.name === n))).toBe(true);
  const registry = createExtensionRegistry(BUILTIN_EXTENSIONS, {}, { warn: () => {} });
  expect(() => registry.routes({ nope: () => [] })).toThrow('route factories for unknown extensions: nope');
});
