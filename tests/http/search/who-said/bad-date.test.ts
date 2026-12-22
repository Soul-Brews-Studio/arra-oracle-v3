/** A said_after that is not a date is a 400, not an unfiltered answer (#3433). */
import { expect, test } from 'bun:test';
import { search } from './_fixture.ts';

test('invalid date is refused', async () => {
  const { status, body } = await search('said_after=yesterday');
  expect(status).toBe(400);
  expect(body.error).toContain('said_after');
});
