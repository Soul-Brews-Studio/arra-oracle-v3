// #3179: a search hit that came from vectors says which collection found it; a hit only full-text search found says nothing extra.
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import '../model-picker/__tests__/kit';
import type { Document } from '../../api/oracle';
import { LogCard } from '../LogCard';

const hit = (over: Partial<Document>): Document => ({
  id: 'learning_2026-12-01_trust', type: 'learning', content: '# Trust\n\nPatterns over intentions.', source_file: 'memory/learnings/2026-12-01_trust.md',
  concepts: ['trust'], ...over,
});
const card = (doc: Document) => renderToStaticMarkup(<MemoryRouter><LogCard doc={doc} /></MemoryRouter>);

test('a vector hit shows the model that produced it', () => {
  expect(card(hit({ source: 'vector', model: 'gemma-ane', score: 0.82, distance: 0.36 }))).toContain('model: gemma-ane');
});

test('a hybrid hit (full-text and vectors both found it) shows the model too', () => {
  expect(card(hit({ source: 'hybrid', model: 'bge-m3' }))).toContain('model: bge-m3');
});

test('a full-text-only hit shows no model', () => {
  const markup = card(hit({ source: 'fts', score: 0.4 }));
  expect(markup).not.toContain('model:');
  expect(markup).toContain('Trust');   // the card itself is drawn
});

test('under model=multi a hit names every collection that found it, best rank first', () => {
  expect(card(hit({ source: 'vector', model: 'gemma-ane', models: ['gemma-ane', 'bge-m3'] }))).toContain('model: gemma-ane, bge-m3');
});

test('switching the model changes what each hit says', () => {
  const before = card(hit({ source: 'vector', model: 'gemma-ane' }));
  const after = card(hit({ source: 'vector', model: 'bge-m3' }));
  expect(before).toContain('model: gemma-ane');
  expect(after).toContain('model: bge-m3');
  expect(after).not.toContain('gemma-ane');
});
