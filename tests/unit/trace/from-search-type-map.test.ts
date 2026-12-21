// searchHitsToFiles maps a document type to a found-file type: principle -> resonance, anything unknown -> other.
import { expect, test } from 'bun:test';
import { searchHitsToFiles } from '@/trace/from-search.ts';
import { hit } from './_hits.ts';

test('types map onto the four found-file types', () => {
  const types = ['learning', 'retro', 'resonance', 'principle', 'pattern', undefined];
  const files = searchHitsToFiles(types.map((type, i) => hit(`d${i}`, { type })));
  expect(files.map((file) => file.type)).toEqual(['learning', 'retro', 'resonance', 'resonance', 'other', 'other']);
  expect(files[4].matchReason).toBe('search hit (pattern): d4');
});
