/** oracle_search {project: [...]}: several projects at once; a single project keeps its old meaning. */
import { expect, test } from 'bun:test';
import { search } from './_filters-fixture.ts';

test('an array of two projects: both plus the universal note', async () => {
  const r = await search({ project: ['github.com/laris-co/alpha', 'github.com/other-org/gamma'] });
  expect(r.ids).toEqual(['a-learning', 'a-retro', 'o-learning', 'u-learning']);
  expect(r.body.metadata.project).toBe('github.com/laris-co/alpha,github.com/other-org/gamma');
});

test('a comma list is the same as an array', async () => {
  const r = await search({ project: 'github.com/laris-co/alpha,github.com/other-org/gamma' });
  expect(r.ids).toEqual(['a-learning', 'a-retro', 'o-learning', 'u-learning']);
});

test('one project string: that project plus universal, metadata.project unchanged', async () => {
  const r = await search({ project: 'github.com/laris-co/alpha' });
  expect(r.ids).toEqual(['a-learning', 'a-retro', 'u-learning']);
  expect(r.body.metadata.project).toBe('github.com/laris-co/alpha');
});
