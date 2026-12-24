/** GET /api/search returns said_by, posted_by, said_at and room on a hit that has them, and leaves empty ones out (#3433). */
import { expect, test } from 'bun:test';
import { search } from './_fixture.ts';

test('who-said-it fields on the hits', async () => {
  const { hit } = await search();
  expect(hit('n-ada')).toMatchObject({ said_by: 'Ada', posted_by: 'Bo', said_at: '2026-12-20T10:00:00.000Z', room: 'garden' });
  expect(hit('n-date').said_at).toBe('2026-12-22'); // a date stays a date
  expect(hit('n-date')).not.toHaveProperty('posted_by');
  for (const key of ['said_by', 'posted_by', 'said_at', 'room']) expect(hit('n-bare')).not.toHaveProperty(key);
});
