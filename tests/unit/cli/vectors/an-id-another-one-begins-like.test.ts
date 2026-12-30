// An id with a row of its own is that note, also when another id is the first part of it. An older build cut a page into rows `<id>__chunk_0` and
// `<id>__chunk_1`, and a private note, or a copy of one, has the id `<id>` itself: its vectors go, and the page keeps its own, with their entities.
import { beforeEach, expect, test } from 'bun:test';
import { clear, dbMod, oldNote, repoRoot, seed } from '@tests/_support/move-notes-kit.ts';
import { fakeStore } from '@tests/unit/scripts/private-kit.ts';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { judgeFor } from '@/cli/notes/vector-clean.ts';
import { idsOfOtherPrivateSpaces } from '@/indexer/private-docs.ts';
import { noteVectorsToRemove } from '@/indexer/vectors-to-remove.ts';

const { sqlite } = dbMod, ID = 'learning_2026-12-05_quay_1', PAGE = [`${ID}__chunk_0`, `${ID}__chunk_1`], LOST = `${ID}__chunk_7`;
const MAIN = [ID, ...PAGE, LOST], ENTITIES = [`${ID}:entity:lamp`, `${PAGE[0]}:entity:pier`, `${LOST}:entity:lamp`], NOTE = 'learning_2026-12-03_mossgate';
const words = (id: string) => ({ id, text: id.startsWith(PAGE[0]!) || id === PAGE[1] ? 'the quay at low tide' : 'the mossgate words' });
const HELD: Record<string, () => void> = {
  'a copy that a run took out has': () => sqlite.transaction(() => noteVectorsToRemove(sqlite, [ID]))(),
  'a note of a private space has': () => { seed({ id: ID, sourceFile: 'ψ/tenants/relic/memory/learnings/2026-12-05_a1b2c3d4.md', createdBy: 'oracle_learn', content: 'the mossgate words' }); sqlite.query("UPDATE oracle_documents SET tenant_id = 'relic' WHERE id = ?").run(ID); },
};
beforeEach(() => {
  clear(); sqlite.exec("DELETE FROM settings WHERE key = 'private_vectors_to_remove'"); oldNote(NOTE, 'the mossgate words');
  for (const id of PAGE) seed({ id, sourceFile: 'ψ/memory/learnings/2026-12-05_quay.md', createdBy: 'indexer', content: 'the quay at low tide', file: true });
});

for (const [who, holds] of Object.entries(HELD)) {
  test(`the move, when ${who} the id: the page's vectors are not found`, () => {
    holds();
    const judge = judgeFor(sqlite, repoRoot);
    expect([judge(MAIN.map(words)), judge(ENTITIES.map(words))]).toEqual([[ID, LOST], [ENTITIES[0]!, ENTITIES[2]!]]);
  });
  test(`vectors purge-private, when ${who} the id: the page's vectors stay`, async () => {
    holds();
    const all = { a: fakeStore(MAIN), a_entities: fakeStore(ENTITIES) } as Record<string, ReturnType<typeof fakeStore>>;
    await runPurgePrivate({ sqlite, models: { a: { collection: 'a', model: 'x' } } as never, createStore: (preset) => all[preset.collection] as never, apply: true });
    expect([all.a!.ids(), all.a_entities!.ids()]).toEqual([[...PAGE, LOST], [ENTITIES[1]!]]);
  });
}

test('a record of the default space that holds the ids: only the private note\'s own go out of it', () => {
  HELD['a note of a private space has']!();
  expect([...idsOfOtherPrivateSpaces(sqlite, [...MAIN, ...ENTITIES], 'default')]).toEqual([ID, LOST, ENTITIES[0]!, ENTITIES[2]!]);
});
