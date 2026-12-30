/** ?type= takes any content type the server knows, built-in or owner-defined, one or several. */
import { expect, test } from 'bun:test';
import { search } from './_filters-fixture.ts';

test('an owner-defined type (finding) filters', async () => {
  expect((await search('type=finding')).ids).toEqual(['b-finding']);
  expect((await search('type=discord-day')).ids).toEqual(['o-day']);
});

test('a built-in type still filters; type=all is no filter', async () => {
  expect((await search('type=retro')).ids).toEqual(['a-retro']);
  expect((await search('type=all')).ids).toHaveLength(7);
});

test('several types: a comma list or a repeated parameter', async () => {
  expect((await search('type=finding,retro')).ids).toEqual(['a-retro', 'b-finding']);
  expect((await search('type=finding&type=discord-day')).ids).toEqual(['b-finding', 'o-day']);
});
