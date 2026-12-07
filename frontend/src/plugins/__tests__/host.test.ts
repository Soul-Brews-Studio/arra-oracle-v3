/**
 * The plugin SDK's server side (src/plugins/host.ts): a plugin reads and saves its own settings through the
 * catalog, the header menu through /api/menu/nav, and finds its ui[] files by name. Fetch is stubbed; the routes
 * themselves are covered in tests/http/plugins and tests/tools/menu-tool.
 */
import { afterEach, expect, test } from 'bun:test';
import { createHost } from '../host';

const calls: Array<{ url: string; method: string; body?: string }> = [];
const real = globalThis.fetch;
const reply = (data: unknown) => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
afterEach(() => { globalThis.fetch = real; calls.length = 0; });
const stub = (answer: (url: string) => unknown) => {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body as string | undefined });
    return reply(answer(String(url)));
  }) as typeof fetch;
};
const host = () => createHost('office-8bit', { setTitle: () => {}, controls: null });

test('ui(file) is the plugin\'s own file route', () => {
  expect(host().ui('oracle-8bit_bg.wasm')).toEndWith('/api/plugins/office-8bit/ui/oracle-8bit_bg.wasm');
});

test('config.get reads this plugin\'s values out of the catalog; config.set posts { config } to its catalog route', async () => {
  stub(() => ({ data: [{ name: 'other', config: { app: { value: 'x' } } }, { name: 'office-8bit', config: { app: { value: 'war-room' }, people: { value: 24 } } }] }));
  expect(await host().config.get()).toEqual({ app: 'war-room', people: 24 });
  calls.length = 0;
  stub(() => ({ ok: true }));
  await host().config.set({ app: 'superman' });
  expect(calls[0]).toMatchObject({ method: 'POST', body: JSON.stringify({ config: { app: 'superman' } }) });
  expect(calls[0].url).toEndWith('/api/plugins/catalog/office-8bit');
});

test('menu.set posts the whole menu to /api/menu/nav; a refused change rejects with the server\'s error', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: 'sections[0].tabs[0].path must start with /' }), { status: 400 })) as unknown as typeof fetch;
  await expect(host().menu.set([{ key: 'x', label: 'X', tabs: [{ label: 'a', path: 'nope' }] }])).rejects.toThrow('must start with /');
});

test('data(name) is one fetch shared by every plugin that asks within a minute; a failure is not remembered', async () => {
  let n = 0;
  globalThis.fetch = (async () => { n++; return reply({ total: 1, documents: [] }); }) as unknown as typeof fetch;
  const a = createHost('brain-view', { setTitle: () => {}, controls: null }), b = createHost('map3d', { setTitle: () => {}, controls: null });
  await Promise.all([a.data('map3d'), b.data('map3d'), a.data('map3d')]);
  expect(n).toBe(1);
  globalThis.fetch = (async () => new Response('{}', { status: 503 })) as unknown as typeof fetch;
  await expect(a.data('oracles')).rejects.toThrow('GET /api/oracles: HTTP 503');
  globalThis.fetch = (async () => reply({ projects: [] })) as unknown as typeof fetch;
  expect(await a.data('oracles')).toEqual({ projects: [] });
});

test('a GET carries no content-type (a simple request, no CORS preflight, as a plugin\'s own fetch); a POST does', async () => {
  const seen: Array<Record<string, string> | undefined> = [];
  globalThis.fetch = (async (_url: string, init?: RequestInit) => { seen.push(init?.headers as Record<string, string> | undefined); return reply({ ok: true }); }) as unknown as typeof fetch;
  await host().fetchJson('/api/oracles');
  await host().config.set({ app: 'office' });
  expect(seen[0]?.['content-type']).toBeUndefined();
  expect(seen[1]?.['content-type']).toBe('application/json');
});
