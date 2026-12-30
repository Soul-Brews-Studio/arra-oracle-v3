/** GET /api/search?room= keeps only what was said there, and ANDs with the other filters (#3433). */
import { expect, test } from 'bun:test';
import { search } from './_fixture.ts';

test('room filter', async () => {
  expect((await search('room=shed')).ids).toEqual(['n-date']);
  expect((await search('room=shed&said_by=Ada')).ids).toEqual([]);
});
