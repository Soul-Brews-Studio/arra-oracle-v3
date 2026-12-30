/** One ?project= behaves as before: that project plus the universal notes, lowercased. */
import { expect, test } from 'bun:test';
import { search } from './_filters-fixture.ts';

test('project=<one>: that project and the project-less note, nothing else', async () => {
  const r = await search('project=github.com/laris-co/alpha');
  expect(r.ids).toEqual(['a-learning', 'a-retro', 'u-learning']);
});

test('the project is matched in lowercase, as before', async () => {
  expect((await search('project=GitHub.com/Laris-Co/Alpha')).ids).toEqual(['a-learning', 'a-retro', 'u-learning']);
});

test('no filter at all returns every note', async () => {
  const r = await search('');
  expect(r.ids).toHaveLength(7);
  expect(r.body.filters).toBeUndefined();
});
