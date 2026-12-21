/** ?project= takes several projects (comma list or repeated); each also returns the universal notes. */
import { expect, test } from 'bun:test';
import { search } from './_filters-fixture.ts';

test('two projects as a comma list: both, plus the universal note', async () => {
  const r = await search('project=github.com/laris-co/alpha,github.com/other-org/gamma');
  expect(r.ids).toEqual(['a-learning', 'a-retro', 'o-learning', 'u-learning']);
});

test('the same two projects as a repeated parameter', async () => {
  const r = await search('project=github.com/laris-co/alpha&project=github.com/other-org/gamma');
  expect(r.ids).toEqual(['a-learning', 'a-retro', 'o-learning', 'u-learning']);
});
