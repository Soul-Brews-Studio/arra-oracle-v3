/** The Available tab's index management calls: the right route and body, and the server's error text is what the user sees. */
import { afterEach, expect, test } from 'bun:test';
import { addIndex, removeIndex, restoreDefaultIndex } from '../indexes';

const realFetch = globalThis.fetch;
const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
function answer(status: number, json: unknown) {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(json), { status });
  }) as unknown as typeof fetch;
}
afterEach(() => { globalThis.fetch = realFetch; calls.length = 0; });

test('add posts name, url and tokenEnv only when one is given', async () => {
  answer(200, { ok: true });
  await addIndex({ name: ' fleet ', url: 'https://f.example/i.json', tokenEnv: ' ARRA_PLUGIN_INDEX_TOKEN_FLEET ' });
  await addIndex({ name: 'open', url: 'https://o.example/i.json', tokenEnv: '  ' });
  expect(calls.map((c) => [c.method, c.url.replace(/^.*\/api/, '/api'), c.body])).toEqual([
    ['POST', '/api/plugins/indexes', { name: 'fleet', url: 'https://f.example/i.json', tokenEnv: 'ARRA_PLUGIN_INDEX_TOKEN_FLEET' }],
    ['POST', '/api/plugins/indexes', { name: 'open', url: 'https://o.example/i.json' }],
  ]);
});

test('remove deletes by name; removing the default switches it off; restore switches it on', async () => {
  answer(200, { ok: true });
  await removeIndex('fleet');
  await removeIndex('default');
  await restoreDefaultIndex();
  expect(calls.map((c) => [c.method, c.url.replace(/^.*\/api/, '/api'), c.body])).toEqual([
    ['DELETE', '/api/plugins/indexes/fleet', undefined],
    ['PUT', '/api/plugins/indexes/default', { include: false }],
    ['PUT', '/api/plugins/indexes/default', { include: true }],
  ]);
});

test('a refusal throws the server\'s own message', async () => {
  answer(409, { error: 'ORACLE_PLUGIN_INDEX is set and overrides plugin-indexes.json' });
  await expect(addIndex({ name: 'a', url: 'https://a.example/i.json' })).rejects.toThrow('ORACLE_PLUGIN_INDEX is set');
});
