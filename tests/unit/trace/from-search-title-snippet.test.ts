// searchHitsToFiles: title is the hit's title, else its first non-empty line without '#'; snippet is the first 200 chars.
import { expect, test } from 'bun:test';
import { searchHitsToFiles } from '@/trace/from-search.ts';
import { hit } from './_hits.ts';

test('title and snippet come from the hit', () => {
  const long = `\n\n## Heading line\n${'x'.repeat(300)}`;
  const [titled, untitled, empty] = searchHitsToFiles([hit('a', { title: 'Given title' }), hit('b', { content: long }), hit('c', { content: '' })]);
  expect(titled.title).toBe('Given title');
  expect(untitled.title).toBe('Heading line');
  expect(untitled.snippet).toBe(long.trim().slice(0, 200));
  expect(empty.title).toBeUndefined();
  expect(empty.snippet).toBeUndefined();
  expect(empty.path).toBe('ψ/memory/learnings/c.md');
});
