/** oracle_search returns said_by, posted_by, said_at and room on a hit that has them (#3433). */
import { expect, test } from 'bun:test';
import { ctx, search } from '../_filters-fixture.ts';

ctx.sqlite.prepare(`UPDATE oracle_documents SET said_by = 'Ada', posted_by = 'Bo', said_at = '2026-12-22', room = 'garden' WHERE id = 'a-retro'`).run();

test('who-said-it fields on the hits', async () => {
  const { body } = await search({});
  const hit = (id: string) => body.results.find((r: any) => r.id === id);
  expect(hit('a-retro')).toMatchObject({ said_by: 'Ada', posted_by: 'Bo', said_at: '2026-12-22', room: 'garden' });
  expect(hit('a-learning')).not.toHaveProperty('said_by');
});
