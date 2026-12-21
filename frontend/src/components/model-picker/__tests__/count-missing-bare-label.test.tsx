// #3179: when the server gives no usable row count for a collection, its entry is the bare key. Never "undefined" or "NaN".
import { expect, test } from 'bun:test';
import { drawPicker, drawnOptions, SERVER } from './kit';

const labels = (body: unknown) => drawnOptions(drawPicker(body)).map((o) => o.label);
const BARE = ['gemma-ane', 'bge-m3', 'multi (all models)'];

test('no doc_counts at all (an older server): bare keys', () => {
  const { doc_counts: _dropped, ...older } = SERVER;
  expect(labels(older)).toEqual(BARE);
});

test('a count that is not a real number is not shown', () => {
  for (const bad of [null, 'many', Number.NaN, Number.POSITIVE_INFINITY, -1, {}]) {
    expect(labels({ ...SERVER, doc_counts: { 'bge-m3': bad, 'gemma-ane': bad } })).toEqual(BARE);
  }
});

test('a collection whose store is down reports 0 rows it never counted: no count, and it is still offered', () => {
  const down = structuredClone(SERVER);
  down.doc_counts['bge-m3'] = 0;
  Object.assign(down.health['bge-m3'], { ok: false, status: 'down', error: 'connection refused' });
  expect(labels(down)).toEqual(['gemma-ane · 95,163', 'bge-m3', 'multi (all models)']);
});

test('nothing in the drawn picker ever reads "undefined" or "NaN"', () => {
  const { doc_counts: _dropped, ...older } = SERVER;
  for (const body of [older, { ...SERVER, doc_counts: { 'bge-m3': Number.NaN } }, { ...SERVER, doc_counts: null }, {}, null]) {
    const markup = drawPicker(body);
    expect(markup).not.toContain('undefined');
    expect(markup).not.toContain('NaN');
  }
});
