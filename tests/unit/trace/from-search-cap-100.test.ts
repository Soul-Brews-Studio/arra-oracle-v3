// searchHitsToFiles keeps at most MAX_TRACE_HITS (100) hits.
import { expect, test } from 'bun:test';
import { MAX_TRACE_HITS, searchHitsToFiles } from '@/trace/from-search.ts';
import { hit } from './_hits.ts';

test('only the first 100 hits are kept', () => {
  expect(MAX_TRACE_HITS).toBe(100);
  const files = searchHitsToFiles(Array.from({ length: 130 }, (_, i) => hit(`doc_${i}`)));
  expect(files).toHaveLength(100);
  expect(files.at(-1)?.id).toBe('doc_99');
});
