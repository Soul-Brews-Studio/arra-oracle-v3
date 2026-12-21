/** oracle_search {type}: any content type the server knows, several allowed; an unknown one is refused. */
import { expect, test } from 'bun:test';
import { search } from './_filters-fixture.ts';

test('an owner-defined type (finding, discord-day) filters', async () => {
  expect((await search({ type: 'finding' })).ids).toEqual(['b-finding']);
  expect((await search({ type: ['finding', 'discord-day'] })).ids).toEqual(['b-finding', 'o-day']);
});

test('built-in types and "all" still work', async () => {
  expect((await search({ type: 'retro' })).ids).toEqual(['a-retro']);
  expect((await search({ type: 'all' })).ids).toHaveLength(7);
});

test('an unknown type throws with the known ones listed', async () => {
  await expect(search({ type: 'nonesuch' })).rejects.toThrow(/Unknown type: nonesuch\. Known types: all, .*discord-day.*finding.*learning/);
});
