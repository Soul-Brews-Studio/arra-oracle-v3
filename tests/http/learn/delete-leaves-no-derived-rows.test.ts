// DELETE /api/learn/:id (#3456): the row stays, marked; nothing made from the note's text does.
import { expect, test } from 'bun:test';
import { dbMod, postLearn } from './_tenant-kit.ts';
import { EVERY_TABLE, pointer, seedNote, seedSideRows, tablesHolding } from '@tests/unit/indexer/remove-documents/_kit.ts';

const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');

test('a deleted learning keeps its row only; another note keeps everything', async () => {
  const created = await postLearn({ pattern: 'Tie the Boat Club dinghy with two ropes', concepts: ['boats'] });
  const id = created.body.id as string;
  dbMod.sqlite.query('DELETE FROM oracle_entity_links WHERE document_id = ?').run(id);
  seedSideRows(dbMod.sqlite, id, 'default');
  seedNote(dbMod.sqlite, 'other-note');
  expect(tablesHolding(dbMod.sqlite, id)).toEqual(EVERY_TABLE);

  const res = await learnRoutes.handle(new Request(`http://local/api/learn/${id}`, { method: 'DELETE' }));
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ id, deleted: 'soft' });

  expect(tablesHolding(dbMod.sqlite, id)).toEqual(['oracle_documents']);
  expect(tablesHolding(dbMod.sqlite, 'other-note')).toEqual(EVERY_TABLE);
  expect(pointer(dbMod.sqlite, 'default', 'shared')).toEqual(['other-note']);
});
