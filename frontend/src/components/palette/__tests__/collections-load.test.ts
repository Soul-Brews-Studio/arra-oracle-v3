// #3179: the picker and the palette read the list with ONE request, GET <base>/vector/config. The picker has to tell
// "the server could not answer" (null) from "nothing is enabled"; the palette keeps getting an empty list for both.
import { afterEach, expect, test } from 'bun:test';
import { fetchPaletteCollections, loadPaletteCollections } from '../collections';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const body = { config: { collections: { 'gemma-ane': { model: 'embeddinggemma', primary: true }, 'bge-m3': { model: 'bge-m3', enabled: false } } }, doc_counts: { 'gemma-ane': 95163 } };

function serve(answer: () => Response): string[] {
  const asked: string[] = [];
  globalThis.fetch = (async (input: unknown) => { asked.push(String(input)); return answer(); }) as unknown as typeof fetch;
  return asked;
}

test('one request to <base>/vector/config gives the enabled collections with their rows', async () => {
  const asked = serve(() => Response.json(body));
  expect(await loadPaletteCollections('/api/v1')).toEqual({ options: [{ key: 'gemma-ane', label: 'gemma-ane', count: 95163 }], primary: 'gemma-ane' });
  expect(asked).toEqual(['/api/v1/vector/config']);
});

test('a server that cannot answer is null for the picker', async () => {
  serve(() => Response.json({ error: 'nope' }, { status: 503 }));
  expect(await loadPaletteCollections('/api/v1')).toBeNull();
});

test('the palette still gets an empty list then, as before', async () => {
  serve(() => Response.json({ error: 'nope' }, { status: 503 }));
  expect(await fetchPaletteCollections()).toEqual({ options: [], primary: null });
});
