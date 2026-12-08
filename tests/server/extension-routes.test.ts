// Route clusters as extensions (design phase 6): forum and feed are mounted by the registry (schedule left for a plugin, #3151).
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

test('on: the clusters are mounted, and schedule is not a core route any more (it is a plugin, #3151)', () => {
  const on = paths({});
  for (const p of ['GET /api/threads', 'GET /api/feed/', 'GET /api/health']) expect(on.has(p)).toBe(true);
  expect(on.has('GET /api/schedule')).toBe(false);
});

test('forum off: its routes are gone, feed and the core stay', async () => {
  const off = paths({ ORACLE_DISABLE_EXTENSION: 'forum' });
  expect(off.has('GET /api/threads')).toBe(false);
  expect(off.has('GET /api/thread/:id')).toBe(false);
  expect(off.has('GET /api/feed/')).toBe(true);
  expect(off.has('GET /api/health')).toBe(true);
});

test('forum off: GET /api/threads answers 404', async () => {
  setExtensionsForTests(createExtensionRegistry(BUILTIN_EXTENSIONS, { ORACLE_DISABLE_EXTENSION: 'forum' }, { warn: () => {} }));
  const res = await createApp({ unifiedPlugins: runtime() }).handle(new Request('http://127.0.0.1/api/threads'));
  expect(res.status).toBe(404);
});

test('every route extension, switched off alone, takes away only its own routes', () => {
  // federation is opt-in, so the baseline opts it in; then every extension is switched off the same way.
  const all = paths({ ORACLE_ENABLED_PLUGINS: 'federation' });
  const owned = new Map<string, string[]>();
  for (const e of BUILTIN_EXTENSIONS.filter((x) => EXTENSION_ROUTES[x.name])) {
    const off = paths({ ORACLE_ENABLED_PLUGINS: 'federation', ORACLE_DISABLE_EXTENSION: e.name });
    const gone = [...all].filter((p) => !off.has(p));
    expect([e.name, gone.length > 0]).toEqual([e.name, true]);
    expect([...off].every((p) => all.has(p))).toBe(true);
    for (const p of gone) { expect([p, owned.get(p)]).toEqual([p, undefined]); owned.set(p, [e.name]); }
  }
});

test('federation is opt-in: off by default, mounted with ORACLE_ENABLED_PLUGINS=federation', async () => {
  expect(paths({}).has('GET /api/federation/status')).toBe(false);
  setExtensionsForTests(createExtensionRegistry(BUILTIN_EXTENSIONS, { ORACLE_ENABLED_PLUGINS: 'federation' }, { warn: () => {} }));
  const res = await createApp({ unifiedPlugins: runtime() }).handle(new Request('http://127.0.0.1/api/federation/status'));
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ ok: true, provider: 'arra-oracle-federation' });
});

test('route factories come only from the server-side map, and name real extensions', () => {
  expect(Object.keys(EXTENSION_ROUTES).every((n) => BUILTIN_EXTENSIONS.some((e) => e.name === n))).toBe(true);
  const registry = createExtensionRegistry(BUILTIN_EXTENSIONS, {}, { warn: () => {} });
  expect(() => registry.routes({ nope: () => [] })).toThrow('route factories for unknown extensions: nope');
});
