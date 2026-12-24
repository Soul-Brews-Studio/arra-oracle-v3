/** With a who-said-it filter a superseded note is returned as itself: its successor may be someone else's words (#3433). */
import { expect, test } from 'bun:test';
import { search, sqlite } from './_fixture.ts';

sqlite.prepare("UPDATE oracle_documents SET superseded_by = 'n-date', superseded_at = 2 WHERE id = 'n-ada'").run();

test('said_by does not answer with another person', async () => {
  const { ids, hit } = await search('said_by=Ada');
  expect(ids).toEqual(['n-ada']);
  expect(hit('n-ada').superseded_by).toBe('n-date');
});
