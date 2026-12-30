/** GET /api/search?said_after=&said_before=: both inclusive, a date covers its whole day, no said_at = no match (#3433). */
import { expect, test } from 'bun:test';
import { search } from './_fixture.ts';

test('said_after and said_before', async () => {
  expect((await search('said_after=2026-12-21')).ids).toEqual(['n-date']);
  expect((await search('said_before=2026-12-20')).ids).toEqual(['n-ada']);
  expect((await search('said_after=2026-12-22T12:00:00Z')).ids).toEqual(['n-date']);
  expect((await search('said_after=2026-12-20&said_before=2026-12-22')).ids).toEqual(['n-ada', 'n-date']);
});
