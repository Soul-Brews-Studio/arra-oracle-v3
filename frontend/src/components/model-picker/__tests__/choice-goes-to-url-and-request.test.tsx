// #3179: choosing a model writes ?model= into the URL, and the next search request of that URL carries it.
// The primary is the default: choosing it takes ?model= out again and the request names no model.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER } from './kit';
import { paletteCollections } from '../../palette/collections';
import { searchForUrl } from '../../../pages/searchUrl';
import { ModelSelect } from '../ModelPicker';
import { modelOptions } from '../options';
import { urlWithModel, urlWithQuery } from '../urlModel';

const realFetch = globalThis.fetch;
let asked: URL[] = [];
beforeEach(() => {
  asked = [];
  globalThis.fetch = (async (input: unknown) => {
    asked.push(new URL(String(input), 'http://studio.test'));
    return Response.json({ results: [], total: 0, query: '' });
  }) as unknown as typeof fetch;
});
afterEach(() => { globalThis.fetch = realFetch; });

const { options, primary } = paletteCollections(SERVER);

/** The page: its URL, and the picker whose change handler rewrites that URL (Search.tsx does exactly this). */
function page(url: string) {
  const state = { params: new URLSearchParams(url) };
  const picker = ModelSelect({
    options: modelOptions(options, { multi: 'multi', count: String }),
    value: primary ?? '',
    label: 'Embedding model',
    onChange: (choice) => { state.params = urlWithModel(state.params, choice, primary); },
  });
  const choose = (value: string) => (picker.props as { onChange: (event: { target: { value: string } }) => void }).onChange({ target: { value } });
  return { state, choose };
}

test('choosing bge-m3 puts model=bge-m3 in the URL and in the next request', async () => {
  const { state, choose } = page('q=trust');
  choose('bge-m3');
  expect(state.params.toString()).toBe('q=trust&model=bge-m3');
  await searchForUrl(state.params);
  expect(asked).toHaveLength(1);
  expect(asked[0].pathname.endsWith('/search')).toBe(true);
  expect(asked[0].searchParams.get('q')).toBe('trust');
  expect(asked[0].searchParams.get('model')).toBe('bge-m3');
});

test('choosing multi asks for model=multi', async () => {
  const { state, choose } = page('q=trust');
  choose('multi');
  expect(state.params.get('model')).toBe('multi');
  await searchForUrl(state.params);
  expect(asked[0].searchParams.get('model')).toBe('multi');
});

test('choosing the primary again leaves the URL clean and the request names no model', async () => {
  const { state, choose } = page('q=trust&model=bge-m3');
  choose('gemma-ane');
  expect(state.params.toString()).toBe('q=trust');
  await searchForUrl(state.params);
  expect(asked[0].searchParams.has('model')).toBe(false);
});

test('a new query keeps the chosen model', async () => {
  const next = urlWithQuery(new URLSearchParams('q=trust&model=bge-m3'), 'safety');
  expect(next.toString()).toBe('q=safety&model=bge-m3');
  await searchForUrl(next);
  expect(asked[0].searchParams.get('q')).toBe('safety');
  expect(asked[0].searchParams.get('model')).toBe('bge-m3');
});

test('Search.tsx is wired to these same three: the picker rewrites the URL, a new query keeps the model, the URL is what is asked', () => {
  const src = readFileSync(join(import.meta.dir, '..', '..', '..', 'pages', 'Search.tsx'), 'utf8');
  expect(src).toContain('onChange={(choice) => setSearchParams(urlWithModel(searchParams, choice, choices.primary))}');
  expect(src).toContain('setSearchParams(urlWithQuery(searchParams, q))');
  expect(src).toContain('await searchForUrl(params)');
});
