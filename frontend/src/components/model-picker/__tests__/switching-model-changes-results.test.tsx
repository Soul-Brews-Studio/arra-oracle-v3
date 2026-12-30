// #3179: switching the model changes the result list and the model each hit shows. Two models of a fake server answer
// the same query differently; the request is the one the page makes from its URL, the cards are the ones it draws.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import './kit';
import type { Document } from '../../../api/oracle';
import { searchForUrl } from '../../../pages/searchUrl';
import { LogCard } from '../../LogCard';
import { urlWithModel } from '../urlModel';

const doc = (id: string, over: Partial<Document>): Document => ({
  id, type: 'learning', content: `# ${id}\n\nbody`, source_file: `memory/${id}.md`, concepts: [], ...over,
});
const ANSWERS: Record<string, Document[]> = {
  'gemma-ane': [doc('alpha-note', { source: 'vector', model: 'gemma-ane' })],
  'bge-m3': [doc('beta-note', { source: 'vector', model: 'bge-m3' }), doc('fts-note', { source: 'fts' })],
};

const realFetch = globalThis.fetch;
beforeEach(() => {
  globalThis.fetch = (async (input: unknown) => {
    const model = new URL(String(input), 'http://studio.test').searchParams.get('model') ?? 'gemma-ane';
    return Response.json({ results: ANSWERS[model], total: ANSWERS[model].length, query: 'trust' });
  }) as unknown as typeof fetch;
});
afterEach(() => { globalThis.fetch = realFetch; });

async function drawList(url: URLSearchParams): Promise<string> {
  const { results } = await searchForUrl(url);
  return results.map((d) => renderToStaticMarkup(<MemoryRouter><LogCard doc={d} /></MemoryRouter>)).join('');
}

test('the primary and another model give different lists, each hit naming its own model', async () => {
  const start = new URLSearchParams('q=trust');
  const primaryList = await drawList(start);
  const chosen = await drawList(urlWithModel(start, 'bge-m3', 'gemma-ane'));
  expect(primaryList).toContain('alpha-note');
  expect(primaryList).toContain('model: gemma-ane');
  expect(primaryList).not.toContain('beta-note');
  expect(chosen).toContain('beta-note');
  expect(chosen).toContain('model: bge-m3');
  expect(chosen).not.toContain('alpha-note');
  expect(chosen.match(/model: /g)).toHaveLength(1);   // the full-text hit of that list names no model
});
