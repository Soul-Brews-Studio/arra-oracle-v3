/** oracle_search mode=vector: said_by, room and the said_at range drop vector hits too (#3433). */
import { expect, test } from 'bun:test';
import { ctx, search } from '../_filters-fixture.ts';

ctx.sqlite.prepare(`UPDATE oracle_documents SET said_by = 'Ada', said_at = '2026-12-22', room = 'garden' WHERE id = 'a-retro'`).run();

test('who-said-it filters on the vector leg', async () => {
  for (const filter of [{ said_by: 'Ada' }, { room: ['garden'] }, { said_after: '2026-12-22' }, { said_before: '2026-12-22' }]) {
    expect((await search({ mode: 'vector', ...filter })).ids).toEqual(['a-retro']);
  }
});
