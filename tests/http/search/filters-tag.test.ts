/** ?tag= matches a note carrying ANY of the given concepts (match=all: every one), case-insensitively. */
import { expect, test } from 'bun:test';
import { search } from './_filters-fixture.ts';

test('tag=ops: every note with the ops concept', async () => {
  expect((await search('tag=ops')).ids).toEqual(['a-learning', 'b-finding', 'o-day', 'o-learning']);
});

test('tag=chat,infra: ANY of them; Infra (capital) counts as infra', async () => {
  expect((await search('tag=chat,infra')).ids).toEqual(['a-learning', 'm-learning', 'o-day', 'o-learning', 'u-learning']);
});

test('match=all: only notes carrying every tag', async () => {
  expect((await search('tag=ops,infra&match=all')).ids).toEqual(['a-learning', 'o-learning']);
  expect((await search('match=nope')).status).toBe(400);
});
