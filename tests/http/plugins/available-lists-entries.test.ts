/** GET /api/plugins/available lists the index entries with installed: false and the source to install, and filters by ?provides= and ?q=. */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import availableList from '@/routes/plugins/available-list.ts';
import { Elysia } from 'elysia';
import { fakeIndex } from './available-fixture.ts';

const index = fakeIndex();
const app = new Elysia().use(availableList);
const get = async (path: string) => {
  const res = await app.handle(new Request(`http://arra.local${path}`));
  return { status: res.status, json: await res.json() as any };
};

beforeEach(() => configureInstalledPlugins([]));
afterAll(() => index.restore());

test('lists every entry as not installed, with the source to hand to the install route', async () => {
  const { status, json } = await get('/api/plugins/available');
  expect(status).toBe(200);
  expect(json.count).toBe(3);
  expect(json.warnings).toEqual([]);
  expect(json.plugins[0]).toEqual({
    name: 'embed-ollama', repo: 'acme/arra-embed-ollama', provides: ['embedder'], description: 'Embeddings from a local Ollama', minArra: '26.12.0',
    installed: false, source: 'acme/arra-embed-ollama', index: expect.any(String),
  });
  expect(json.index).toMatchObject({ url: index.url, from: 'network' });
});

test('?provides= keeps the entries that provide it; an unknown value is an empty list, 200', async () => {
  const embedder = await get('/api/plugins/available?provides=embedder');
  expect(embedder.json.plugins.map((p: { name: string }) => p.name)).toEqual(['embed-ollama']);
  const mcp = await get('/api/plugins/available?provides=mcp');
  expect(mcp.json.plugins.map((p: { name: string }) => p.name)).toEqual(['solar-panels']);
  const none = await get('/api/plugins/available?provides=nothing-provides-this');
  expect(none.status).toBe(200);
  expect(none.json.plugins).toEqual([]);
});

test('?q= searches name, description and provides', async () => {
  expect((await get('/api/plugins/available?q=ollama')).json.plugins.map((p: { name: string }) => p.name)).toEqual(['embed-ollama']);
  expect((await get('/api/plugins/available?q=SHELL')).json.plugins.map((p: { name: string }) => p.name)).toEqual(['notes-cli']);
});
