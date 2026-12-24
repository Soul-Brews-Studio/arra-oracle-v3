// An id is one key for all spaces, and a private space may take `idea` before somebody stores his own note `idea_1`, or a plugin of his an item of that name. An id that looks like
// a part of a private note's does not make his note one: the head of its file has the id it was stored with, and an index run makes no row without a note file.
import { beforeEach, expect, test } from 'bun:test';
import { headersOf, reindex } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, own, plan, repoRoot, runWithTenant, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { createHostDocuments } from '@/plugins/sdk/documents.ts';

const { sqlite } = dbMod, relic = headersOf('relic'), WORD = 'thistledown', TEXT = `the ${WORD} idea of the owner, long enough to be known again, and written by nobody else`;
const host = createHostDocuments({ search: false, get: false, list: false, learn: true, supersede: false, index: false, put: true }, 'library');
beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; });
const take = async (id: string) => (await call('POST', '/api/learn', { pattern: `a word of relic about ${id.replace(/[_:]/g, ' ')}`, id }, relic)).status;
const rowsWith = (word: string) => (sqlite.query("SELECT d.id FROM oracle_documents d JOIN oracle_fts f ON f.id = d.id WHERE d.tenant_id = 'default' AND f.content LIKE '%' || ? || '%' ORDER BY d.id").all(word) as Array<{ id: string }>).map(({ id }) => id);

/** The id relic takes first, and how the owner stores his own afterwards. */
const LATER: Record<string, { taken: string; store: () => Promise<unknown> }> = {
  'a note with an id of his choice': { taken: 'idea', store: () => call('POST', '/api/learn', { pattern: TEXT, id: 'idea_1' }) },
  'one a plugin learns': { taken: 'idea', store: () => runWithTenant('default', () => host.learn!({ pattern: TEXT, id: 'idea_2' })) },
  'an item of a plugin': { taken: 'plugin_library_vol', store: () => runWithTenant('default', () => host.put!([{ id: 'vol_1', type: 'book', content: TEXT }] as never)) },
  'a long item of a plugin, in chunks': { taken: 'plugin_library_vol', store: () => runWithTenant('default', () => host.put!([{ id: 'vol', type: 'book', content: Array.from({ length: 60 }, (_, i) => `${TEXT}, line ${i}`).join('\n') }] as never)) },
  'a document somebody posts': { taken: 'idea', store: () => call('POST', '/api/doc', { type: 'learning', content: TEXT, id: 'idea_3' }) },
};
for (const [what, { taken, store }] of Object.entries(LATER)) test(`${what}: it stays open`, async () => {
  expect(await take(taken)).toBe(200);
  await store();
  for (const when of ['at the next count', 'after an index run of his']) {
    refreshClosed(sqlite, repoRoot);
    const ids = rowsWith(WORD);
    expect([when, ids.length > 0, closedAmong(sqlite, ids).size]).toEqual([when, true, 0]);
    for (const who of ['default', undefined]) expect([when, who, await shownTo(who, sourceOf(ids[0]!) ?? 'none', ids, WORD)]).toEqual([when, who, expect.arrayContaining(['read by id', 'search', 'list'])]);
    write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n'); await reindex();
  }
  expect(plan().left).toEqual([]);
});

test('what an index run of an older build made of the private note, or of a copy of its file, is a part of it as before', async () => {
  const file = 'ψ/memory/learnings/2026-12-04_idea.md', copy = 'ψ/memory/learnings/2026-12-05_copy.md', words = `the ${WORD} plan of relic, long enough to be known again, and written by nobody else`;
  seed({ id: 'idea', sourceFile: file, createdBy: 'oracle_learn', content: words }); own('idea');
  for (const name of [file, copy]) write(name, `---\ningested_by: oracle_learn\narra_id: idea\n---\n\n${words}\n`);
  seed({ id: 'idea_0', sourceFile: file, createdBy: 'oracle_learn', content: words }); seed({ id: 'idea_1', sourceFile: copy, createdBy: 'oracle_learn', content: words });
  refreshClosed(sqlite, repoRoot);
  for (const [name, id] of [[file, 'idea_0'], [copy, 'idea_1']] as const) for (const who of ['default', undefined]) expect([name, who, await shownTo(who, name, [id], WORD)]).toEqual([name, who, []]);
});

test('an id that is the name of a vector is refused to a private space, and so is a chunk of a note that is there; a chunk of its own note is not', async () => {
  seed({ id: 'plan-nine_1', sourceFile: 'ψ/memory/learnings/2026-12-20_plan-nine.md', createdBy: 'indexer', content: 'a plan of the owner' });
  for (const id of ['plan-nine_1:entity:plan', 'plan-ten:entity:tide', 'plan-nine_1__chunk_0', 'plan-nine_1__chunk_7']) expect([id, await take(id)]).toEqual([id, 409]);
  for (const id of ['relic-log__chunk_3', 'relic-log__chunk_4']) expect([id, await take(id)]).toEqual([id, 200]);
  expect((await call('POST', '/api/learn', { pattern: 'the owner names his own', id: 'plan-nine_1:entity:mine' })).status).toBe(200);
});
