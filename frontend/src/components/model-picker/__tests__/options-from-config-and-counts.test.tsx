// #3179: the picker offers what the server runs. Its entries come from the server's config and its row counts
// (one GET /api/v1/vector/config), the primary first, and the list ends with `multi`.
import { expect, test } from 'bun:test';
import { drawPicker, drawnOptions, SERVER } from './kit';
import { paletteCollections } from '../../palette/collections';

test('every enabled collection is "<key> · <rows>", the primary first, and multi comes last', () => {
  const drawn = drawnOptions(drawPicker(SERVER));
  expect(drawn.map((o) => o.label)).toEqual(['gemma-ane · 95,163', 'bge-m3 · 703', 'multi (all models)']);
  expect(drawn.map((o) => o.value)).toEqual(['gemma-ane', 'bge-m3', 'multi']);
});

test('the rows are the server\'s own doc_counts, per collection key', () => {
  const counted = { ...SERVER, doc_counts: { 'bge-m3': 12, 'gemma-ane': 1234567 } };
  expect(paletteCollections(counted).options).toEqual([
    { key: 'gemma-ane', label: 'gemma-ane', count: 1234567 },
    { key: 'bge-m3', label: 'bge-m3', count: 12 },
  ]);
  expect(drawnOptions(drawPicker(counted)).map((o) => o.label)).toEqual(['gemma-ane · 1,234,567', 'bge-m3 · 12', 'multi (all models)']);
});

test('an empty collection says 0: that is a count, not a missing one', () => {
  const empty = { ...SERVER, doc_counts: { 'bge-m3': 0, 'gemma-ane': 95163 } };
  expect(drawnOptions(drawPicker(empty)).map((o) => o.label)).toContain('bge-m3 · 0');
});
