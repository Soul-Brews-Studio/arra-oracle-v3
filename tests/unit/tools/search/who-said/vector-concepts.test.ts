/** A hit that only the vector side found has its concepts from the document row (#3433). */
import { expect, test } from 'bun:test';
import { search } from '../_filters-fixture.ts';

test('vector-only hit carries the row concepts', async () => {
  const { body } = await search({ mode: 'vector' });
  expect(body.results.find((r: any) => r.id === 'b-finding')).toMatchObject({ source: 'vector', concepts: ['ops'] });
});
