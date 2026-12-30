/** GET /api/search?said_by= keeps only that person's notes, without ASCII case (#3433). */
import { expect, test } from 'bun:test';
import { search } from './_fixture.ts';

test('said_by filter', async () => {
  expect((await search('said_by=ada')).ids).toEqual(['n-ada']);
  expect((await search('said_by=Ada,Bo')).ids).toEqual(['n-ada', 'n-date']);
  expect((await search('said_by=nobody')).ids).toEqual([]);
});
