/** A named space: a hit only the vector side found has its row's concepts and who-said-it fields, and said_by filters it (#3433). */
import { expect, test } from 'bun:test';
import { search } from '../_tenant-vector-fixture.ts';
import { sqlite } from '@/db/index.ts';

sqlite.prepare(`UPDATE oracle_documents SET concepts = '["sea"]', said_by = 'Ada' WHERE id = 'lib-meaning'`).run();

test('vector-only hit carries concepts and said_by', async () => {
  const { body } = await search('library', 'q=wombat&limit=10');
  expect(body.results.find((r) => r.id === 'lib-meaning')).toMatchObject({ source: 'vector', concepts: ['sea'], said_by: 'Ada' });
});

test('said_by applies to the vector leg', async () => {
  const { body } = await search('library', 'q=wombat&limit=10&said_by=Ada');
  expect(body.results.map((r) => r.id)).toEqual(['lib-meaning']);
});
