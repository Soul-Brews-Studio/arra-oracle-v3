/** oracle_search {tag}: a note matches when it carries ANY of the concepts; match "all" asks for every one. */
import { expect, test } from 'bun:test';
import { search } from './_filters-fixture.ts';

test('tag any: an array, case-insensitive', async () => {
  expect((await search({ tag: ['chat', 'INFRA'] })).ids).toEqual(['a-learning', 'm-learning', 'o-day', 'o-learning', 'u-learning']);
});

test('match "all": every tag', async () => {
  expect((await search({ tag: 'ops,infra', match: 'all' })).ids).toEqual(['a-learning', 'o-learning']);
});

test('a note whose concepts column is malformed matches nothing instead of failing the search', async () => {
  const { ctx } = await import('./_filters-fixture.ts');
  ctx.sqlite.prepare("UPDATE oracle_documents SET concepts = 'not json' WHERE id = 'u-learning'").run();
  expect((await search({ tag: 'infra' })).ids).not.toContain('u-learning');
  expect((await search({ tag: 'infra' })).ids).toContain('a-learning');
  ctx.sqlite.prepare("UPDATE oracle_documents SET concepts = '[\"infra\"]' WHERE id = 'u-learning'").run();
});
