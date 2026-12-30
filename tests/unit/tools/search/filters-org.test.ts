/** oracle_search {org}: every project under the org, case-insensitive; the same code as GET /api/search. */
import { expect, test } from 'bun:test';
import { search } from './_filters-fixture.ts';

test('org "laris-co" and "github.com/Laris-Co" match the same four notes', async () => {
  const want = ['a-learning', 'a-retro', 'b-finding', 'm-learning'];
  expect((await search({ org: 'laris-co' })).ids).toEqual(want);
  expect((await search({ org: 'github.com/Laris-Co' })).ids).toEqual(want);
  expect((await search({ org: ['laris-co'] })).body.metadata.filters).toEqual({ org: ['github.com/laris-co'] });
});

test('a repo path is not an org', async () => {
  await expect(search({ org: 'laris-co/alpha' })).rejects.toThrow('Invalid org');
});
