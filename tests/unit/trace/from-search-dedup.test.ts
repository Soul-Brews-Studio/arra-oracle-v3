// searchHitsToFiles keeps each document once: a repeated id (FTS and vector both found it) is one found file.
import { expect, test } from 'bun:test';
import { searchHitsToFiles } from '@/trace/from-search.ts';
import { hit } from './_hits.ts';

test('a repeated id is kept once, in first-seen order', () => {
  const files = searchHitsToFiles([hit('a'), hit('b'), hit('a', { content: 'later copy' }), hit(' b ')]);
  expect(files.map((file) => file.id)).toEqual(['a', 'b']);
  expect(files[0].title).toBe('a');
});
