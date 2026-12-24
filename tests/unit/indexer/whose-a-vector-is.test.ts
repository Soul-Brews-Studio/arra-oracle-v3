// An id that is written down, because its row was a copy of a private note or was closed, can be a note's again. Then the words beside a vector say whose it is:
// one that says nothing but what the note says now is the note's, any other is the old one and nobody's to read (src/indexer/vectors-to-remove.ts).
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { clear, dbMod, longText, oldNote, repoRoot, seed, write } from '@tests/_support/move-notes-kit.ts';
import { learnIn } from '@tests/_support/space-notes-kit.ts';
import { enrichTextWithAcronyms } from '@/search/acronyms.ts';
import { closedAmong, dropClosedList, refreshClosed } from '@/indexer/closed-notes.ts';
import { leftAmong, noteVectorsToRemove, oldAmong, removedVectors, vectorsToRemove } from '@/indexer/vectors-to-remove.ts';
import { entityDocumentsFor } from '@/vector/entities.ts';

const { sqlite } = dbMod, PRIVATE = process.env.ORACLE_PRIVATE_SPACES!, NOW = '# ท่าเรือ\n\nThe MCP server of the harbor, and the ferry at noon.';
beforeEach(() => { clear(); seed({ id: 'again_0', sourceFile: 'ψ/memory/again.md', createdBy: 'indexer', content: NOW }); noteVectorsToRemove(sqlite, ['again_0', 'gone_0']); });
afterEach(() => { process.env.ORACLE_PRIVATE_SPACES = PRIVATE; });

test('the words of the note as it is now, whole or a part, are its own; any others are the old ones, and so is a vector that does not say its words', () => {
  const { isOld } = removedVectors(sqlite)!, old = (id: string, ...texts: Array<string | null | undefined>) => texts.map((text) => isOld(id, text));
  expect(old('again_0', NOW, NOW.slice(0, 30), NOW.replace(/\s+/g, '  '), NOW.normalize('NFD'), 'ท่า\u200bเรือ')).toEqual([false, false, false, false, false]);
  expect(old('again_0', 'the mossgate words', `${NOW} mossgate`, 'ferry mossgate', '', '  ', null, undefined)).toEqual(Array(7).fill(true));
  expect(old('again_0:entity:harbor', 'harbor', 'seeded', 'mossgate')).toEqual([false, false, true]); // a name in the words, one of the concepts, one of neither
  expect(old('again_0__chunk_1', 'the ferry at noon', 'mossgate')).toEqual([false, true]);
  expect(old('gone_0', NOW, 'x')).toEqual([true, true]);
  expect(old('never_written_down', 'mossgate', null)).toEqual([false, false]);
});

test('the line of long forms that is put below the words for the embedder says nothing about whose they are', () => {
  const sent = enrichTextWithAcronyms(NOW);
  expect(sent).toContain('Search expansions: ');
  expect([removedVectors(sqlite)!.isOld('again_0', sent), removedVectors(sqlite)!.isOld('again_0', sent.replace('harbor', 'mossgate'))]).toEqual([false, true]);
});

test('the closest note decides: a section with a row of its own is not what its page was, and a row of a private space has no vector here', async () => {
  seed({ id: 'gone_0__chunk_1', sourceFile: 'ψ/memory/gone.md', createdBy: 'indexer', content: 'the ferry' });
  const hers = await learnIn('relic', 'the mossgate words'); noteVectorsToRemove(sqlite, [hers]);
  const removed = removedVectors(sqlite)!, now = (...ids: string[]) => ids.map(removed.now);
  expect(now('gone_0', 'gone_0__chunk_0', 'gone_0__chunk_1', 'gone_0__chunk_1:entity:a', 'again_0', 'again_0:entity:a', hers, 'other')).toEqual(['nobody', 'nobody', undefined, undefined, 'open', 'open', 'private', undefined]);
  expect([removed.isOld(hers, 'the mossgate words'), removed.isOld('gone_0__chunk_1', 'mossgate')]).toEqual([true, false]);
  const ids = ['gone_0', 'gone_0__chunk_1', 'again_0', hers, 'other'];
  expect([[...leftAmong(sqlite, ids)], [...closedAmong(sqlite, ids)]]).toEqual([['gone_0'], ['gone_0']]);
});

const BESIDE = { type: 'learning', source_file: 'ψ/memory/again.md', concepts: '["seeded"]', tenant_id: 'default' };
test('beside the words of a note that has such an id stands what a run would put there today, and nothing beside any other', async () => {
  const { beside } = removedVectors(sqlite)!, its = entityDocumentsFor({ id: 'again_0', document: NOW, metadata: BESIDE }).find(({ document }) => document === 'seeded')!;
  expect([beside('again_0', NOW), beside('again_0__chunk_1', 'the ferry'), beside(its.id, 'seeded'), beside(its.id)]).toEqual([BESIDE, BESIDE, its.metadata, its.metadata] as never);
  sqlite.exec("UPDATE oracle_documents SET project = 'github.com/acme/harbor', tenant_id = 'Cedar' WHERE id = 'again_0'");
  expect(beside('again_0', NOW)).toEqual({ ...BESIDE, project: 'github.com/acme/harbor', tenant_id: 'cedar' }); // a space in its one spelling: a reader asks for that
  seed({ id: 'odd:entity:name', sourceFile: 'ψ/memory/again.md', createdBy: 'indexer', content: NOW }); // somebody chose it
  const hers = await learnIn('relic', 'the mossgate words'); noteVectorsToRemove(sqlite, [hers, 'odd:entity:name']);
  expect(removedVectors(sqlite)!.beside('odd:entity:name', NOW)).toEqual(BESIDE);
  expect([beside('gone_0', 'x'), beside('never_written_down', 'x'), removedVectors(sqlite)!.beside(hers, 'x')]).toEqual([null, null, null]);
});

test('a vector with the words of the note has to go when a file, a tag, a project, a title or a space beside it is not the one of now, or nobody can read it', () => {
  const { mustGo } = removedVectors(sqlite)!, go = (id: string, text: string, ...beside: unknown[]) => beside.map((one) => mustGo(id, text, one));
  sqlite.exec(`UPDATE oracle_documents SET concepts = '["harbor","quiet lantern"]' WHERE id = 'again_0'`); // as a run, `oracle_learn` and an older run write them
  const tags = (...forms: string[]) => forms.map((concepts) => mustGo('again_0', NOW, { ...BESIDE, concepts }));
  expect(tags('["harbor","quiet lantern"]', 'harbor,quiet lantern', 'quiet lantern, harbor', '["harbor"]', '[]', ',')).toEqual(Array(6).fill(false));
  expect(tags('harbor,mossgate', '["mossgate"]', '"mossgate"', 'mossgate', 'harbor quiet lantern')).toEqual(Array(5).fill(true));
  expect(mustGo('again_0', NOW, { ...BESIDE, concepts: { harbor: 'mossgate' } })).toBe(true);
  sqlite.exec(`UPDATE oracle_documents SET concepts = '["seeded"]' WHERE id = 'again_0'`);
  expect(go('again_0', NOW, {}, BESIDE, { id: 'again_0', indexed_at: 1766400000000 }, { ...BESIDE, project: null, tenant_id: '' })).toEqual([false, false, false, false]);
  expect(go('again_0', NOW, { ...BESIDE, source_file: 'ψ/memory/mossgate.md' }, { ...BESIDE, concepts: '["mossgate"]' }, { ...BESIDE, project: 'mossgate' }, { title: 'mossgate' }, { tenant_id: 'cedar' }, { tags: ['mossgate'] }, null, 'mossgate')).toEqual(Array(8).fill(true));
  expect(go('again_0:entity:seeded', 'seeded', { entity: 'seeded', source_doc_id: 'again_0', tenant_id: 'default', type: 'entity' }, { entity: 'mossgate' }, { source_doc_id: 'mossgate_0' })).toEqual([false, true, true]);
  expect([...go('again_0', 'mossgate', BESIDE), ...go('gone_0', NOW, BESIDE), ...go('never_written_down', 'mossgate', { title: 'mossgate' }, null)]).toEqual([true, true, false, false]);
});

test('of the vectors of a store: the text is asked only of those a note has again, and one the store does not give, or gives twice with other words, is old', async () => {
  const removed = removedVectors(sqlite)!, asked: string[][] = [], ids = ['again_0', 'again_0:entity:a', 'again_0:entity:b', 'gone_0', 'other'];
  const textsOf = async (some: string[]) => { asked.push(some); return { ids: ['again_0', 'again_0:entity:a', 'again_0:entity:a'], documents: [NOW, 'ferry', 'mossgate'], metadatas: [{ title: 'mossgate' }, {}, {}] }; };
  expect([...await oldAmong(removed, ids, textsOf)].sort()).toEqual(['again_0:entity:a', 'again_0:entity:b', 'gone_0']);
  expect(asked).toEqual([['again_0', 'again_0:entity:a', 'again_0:entity:b']]);
  expect([...await oldAmong(removed, ids)].sort()).toEqual(ids.slice(0, 4).sort()); // a store that cannot say
  expect([...await oldAmong(removed, ['gone_0', 'other'], textsOf)]).toEqual(['gone_0']);
  expect(asked).toHaveLength(1);
  expect([...await oldAmong(removed, ['again_0', 'other'], textsOf, removed.mustGo)]).toEqual(['again_0']); // what is taken out: by its words it would stay
});

const PAGE = 'ψ/memory/learnings/2026-12-05_harbor.md', rows = () => (sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ? ORDER BY id').all(PAGE) as Array<{ id: string }>).map(({ id }) => id);
const OPENS: Record<string, () => void> = {
  'a new list without it': () => refreshClosed(sqlite, repoRoot),
  'a list that was taken away, and the next one': () => { dropClosedList(sqlite); refreshClosed(sqlite, repoRoot); },
  'a list that could not be made, and the next one': () => {
    sqlite.exec("CREATE TRIGGER no_list BEFORE INSERT ON settings WHEN NEW.key = 'private_closed_notes' BEGIN SELECT RAISE(ABORT, 'locked'); END");
    try { refreshClosed(sqlite, repoRoot); } finally { sqlite.exec('DROP TRIGGER no_list'); }
    expect(dbMod.getSetting('private_closed_notes')).toBeNull();
    refreshClosed(sqlite, repoRoot);
  },
};
for (const [what, next] of Object.entries(OPENS)) test(`a row that was closed is open again after ${what}: its id is written down with that, and nothing else is`, () => {
  clear(); oldNote('learning_2026-12-03_mossgate', longText('mossgate'));
  write(PAGE, `${longText('mossgate')}\n`); write('ψ/memory/other.md', 'another page\n');
  seed({ id: 'page_0', sourceFile: PAGE, createdBy: 'indexer', content: longText('mossgate') }); seed({ id: 'page_1', sourceFile: PAGE, createdBy: 'indexer', content: longText('mossgate').slice(0, 400) });
  seed({ id: 'other', sourceFile: 'ψ/memory/other.md', createdBy: 'indexer', content: 'another page' });
  refreshClosed(sqlite, repoRoot);
  expect([rows(), [...closedAmong(sqlite, [...rows(), 'other'])].sort(), vectorsToRemove(sqlite)]).toEqual([['page_0', 'page_1'], ['page_0', 'page_1'], []]);
  refreshClosed(sqlite, repoRoot);
  expect(vectorsToRemove(sqlite)).toEqual([]); // still closed
  write(PAGE, '# Harbor\n\nthe ferry leaves at noon\n'); sqlite.query('UPDATE oracle_fts SET content = ? WHERE id IN (?, ?)').run('the ferry leaves at noon', 'page_0', 'page_1');
  next();
  expect([[...closedAmong(sqlite, [...rows(), 'other'])], vectorsToRemove(sqlite).sort()]).toEqual([[], ['page_0', 'page_1']]);
});

test('without a private space nothing is written down and nothing is asked for', () => {
  process.env.ORACLE_PRIVATE_SPACES = '';
  noteVectorsToRemove(sqlite, ['later']);
  expect([vectorsToRemove(sqlite), [...leftAmong(sqlite, ['gone_0'])]]).toEqual([[], []]);
  process.env.ORACLE_PRIVATE_SPACES = PRIVATE;
  expect(vectorsToRemove(sqlite)).toEqual(['again_0', 'gone_0']);
});
