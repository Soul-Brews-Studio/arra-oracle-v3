/** Filters of different kinds combine by AND. */
import { expect, test } from 'bun:test';
import { search } from './_filters-fixture.ts';

test('org + type + tag', async () => {
  expect((await search('org=laris-co&type=learning,finding&tag=ops')).ids).toEqual(['a-learning', 'b-finding']);
});

test('org + project: the project must be under the org', async () => {
  expect((await search('org=laris-co&project=github.com/other-org/gamma')).ids).toEqual([]);
  expect((await search('org=other-org&project=github.com/other-org/gamma')).ids).toEqual(['o-learning']);
});

test('project + type: the universal note stays only when it has the type', async () => {
  expect((await search('project=github.com/laris-co/alpha&type=learning')).ids).toEqual(['a-learning', 'u-learning']);
});
